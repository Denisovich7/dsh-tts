import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createApp } from '../index.js'

const LIST_OUTPUT = [
  'V:True|Microsoft Huihui Desktop|zh-CN|Female',
  'V:True|Microsoft Zira Desktop|en-US|Female',
  '',
].join('\n')
const PCM = Buffer.alloc(3200, 1)
const SYNTH_OUTPUT = `DTS:12:${PCM.length}\n${PCM.toString('base64')}\n`

function sapiRunner(script) {
  if (script.includes('GetInstalledVoices')) return Promise.resolve(LIST_OUTPUT)
  return Promise.resolve(SYNTH_OUTPUT)
}

const WORKSPACE_A = 'C:\\ws\\demo'
const WORKSPACE_B = 'C:\\ws\\other'

function registry() {
  return {
    list() {
      return [
        { id: 'ws-a', path: WORKSPACE_A, title: 'Demo', sessionIds: ['s1'] },
        { id: 'ws-b', path: WORKSPACE_B, title: 'Other', sessionIds: ['s2'] },
      ]
    },
    async resolveByPath(value) {
      const normalized = String(value || '').toLowerCase()
      if (normalized === WORKSPACE_A.toLowerCase()) return this.list()[0]
      if (normalized === WORKSPACE_B.toLowerCase()) return this.list()[1]
      return null
    },
  }
}

function fakeCredentials() {
  let key = null
  return {
    available: true,
    async status() {
      return { available: true, configured: Boolean(key) }
    },
    async readKey() {
      return key
    },
    async setKey(value) {
      if (typeof value !== 'string' || value.length < 8) throw new Error('bad key')
      key = value
    },
    async clearKey() {
      key = null
    },
  }
}

async function withServer(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tts-routes-'))
  const app = createApp(
    {},
    {
      dataDir: dir,
      credentialsPort: fakeCredentials(),
      workspaceRegistry: registry(),
      sessionCwd: (sessionId) =>
        sessionId === 's1' ? WORKSPACE_A : sessionId === 's2' ? WORKSPACE_B : null,
      sapiRunner,
    },
  )
  const server = createServer((req, res) => app.handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/dsh-tts-api`
  async function call(method, route, body, rawBody, extraHeaders) {
    const init = { method, headers: { ...(extraHeaders || {}) } }
    if (rawBody !== undefined) {
      init.headers['content-type'] = 'application/json'
      init.body = rawBody
    } else if (body !== undefined) {
      init.headers['content-type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    const response = await fetch(base + route, init)
    const json = await response.json()
    return { status: response.status, json, text: JSON.stringify(json) }
  }
  // Raw request helper for Host / Origin headers that fetch may normalize away.
  async function rawCall(method, route, { headers = {}, body } = {}) {
    const url = new URL(base)
    const payload =
      body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
    const requestHeaders = { ...headers, host: url.host }
    const hasContentType = Object.keys(requestHeaders).some(
      (name) => name.toLowerCase() === 'content-type',
    )
    if (payload !== undefined && !hasContentType) {
      requestHeaders['content-type'] = 'application/json'
    }
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port: Number(url.port),
          method,
          path: `/dsh-tts-api${route}`,
          headers: requestHeaders,
          setHost: false,
        },
        (res) => {
          let text = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            text += chunk
          })
          res.on('end', () => {
            let json = null
            try {
              json = JSON.parse(text)
            } catch {
              json = null
            }
            resolve({ status: res.statusCode, json, text })
          })
        },
      )
      req.on('error', reject)
      if (payload !== undefined) req.write(payload)
      req.end()
    })
  }
  try {
    await fn({ call, rawCall, app, dir })
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await fs.rm(dir, { recursive: true, force: true })
  }
}

test('settings, consent, workspace gate, prepare/speak/abort flow', async () => {
  await withServer(async ({ call, app }) => {
    const initial = await call('GET', '/settings')
    assert.equal(initial.status, 200)
    assert.equal(initial.json.ok, true)
    assert.equal(initial.json.provider, 'sapi')
    assert.equal(initial.json.voice, 'Microsoft Huihui Desktop')
    assert.equal(initial.json.voices.length, 2)
    assert.equal(initial.json.providerReady, true)
    assert.equal(initial.json.configured, false)

    const boot1 = await call('GET', '/bootstrap?sessionId=s1')
    assert.equal(boot1.status, 200)
    assert.equal(boot1.json.workspace.allowed, false)
    assert.equal(boot1.json.session.enabled, false)
    assert.equal(boot1.json.consentRequired, true)
    assert.equal(boot1.json.provider.id, 'sapi')
    assert.equal(boot1.json.provider.ready, true)

    const saved = await call('PUT', '/settings', {
      provider: 'sapi',
      voice: 'Microsoft Huihui Desktop',
      allowedWorkspaces: [WORKSPACE_A],
    })
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.json.settings.allowedWorkspaces, [WORKSPACE_A])

    const earlyPrepare = await call('POST', '/prepare', {
      sessionId: 's1',
      messageId: 'm1',
      text: '你好。',
    })
    assert.equal(earlyPrepare.status, 403)
    assert.equal(earlyPrepare.json.error.code, 'session_off')

    // Simulate a persisted session switch whose consent was never recorded;
    // the gate must then report consent_required (session before consent).
    await app.stateStore.update((state) => ({
      ...state,
      sessions: {
        ...state.sessions,
        s1: { enabled: true, updatedAt: new Date().toISOString() },
      },
    }))
    const noConsent = await call('POST', '/prepare', {
      sessionId: 's1',
      messageId: 'm0',
      text: '你好。',
    })
    assert.equal(noConsent.status, 403)
    assert.equal(noConsent.json.error.code, 'consent_required')

    const consent = await call('POST', '/consent', {})
    assert.equal(consent.status, 200)
    assert.ok(consent.json.consentAt)

    const toggle = await call('POST', '/session-toggle', { sessionId: 's1', enabled: true })
    assert.equal(toggle.status, 200)
    assert.equal(toggle.json.enabled, true)

    const boot2 = await call('GET', '/bootstrap?sessionId=s1')
    assert.equal(boot2.json.workspace.allowed, true)
    assert.equal(boot2.json.session.enabled, true)
    assert.equal(boot2.json.consentRequired, false)

    const wrongWorkspace = await call('POST', '/prepare', {
      sessionId: 's2',
      messageId: 'm2',
      text: '你好。',
    })
    assert.equal(wrongWorkspace.status, 403)
    assert.equal(wrongWorkspace.json.error.code, 'workspace_not_enabled')

    const unknownSession = await call('GET', '/bootstrap?sessionId=s9')
    assert.equal(unknownSession.status, 200)
    assert.equal(unknownSession.json.workspace.allowed, false)
    assert.equal(unknownSession.json.workspace.reason, 'ungrouped')

    const prepared = await call('POST', '/prepare', {
      sessionId: 's1',
      messageId: 'm1',
      text: '# 标题\n\n**你好**，世界。[链接](https://example.com)\n\n```\ncode\n```',
    })
    assert.equal(prepared.status, 200)
    assert.ok(prepared.json.speechId)
    assert.ok(prepared.json.segments.length >= 1)
    assert.equal(prepared.json.totalChars, '标题\n你好，世界。链接'.length)

    const spoke = await call('POST', '/speak', {
      speechId: prepared.json.speechId,
      index: 0,
    })
    assert.equal(spoke.status, 200)
    assert.equal(spoke.json.mime, 'audio/wav')
    assert.ok(spoke.json.audioBase64.length > 100)
    const wav = Buffer.from(spoke.json.audioBase64, 'base64')
    assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF')
    assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE')
    assert.equal(wav.readUInt32LE(24), 16000)

    const badIndex = await call('POST', '/speak', {
      speechId: prepared.json.speechId,
      index: 999,
    })
    assert.equal(badIndex.status, 400)
    assert.equal(badIndex.json.error.code, 'bad_request')

    const aborted = await call('POST', '/abort', { speechId: prepared.json.speechId })
    assert.equal(aborted.status, 200)
    const gone = await call('POST', '/speak', {
      speechId: prepared.json.speechId,
      index: 0,
    })
    assert.equal(gone.status, 404)
    assert.equal(gone.json.error.code, 'not_found')

    const off = await call('POST', '/session-toggle', { sessionId: 's1', enabled: false })
    assert.equal(off.json.enabled, false)
    const afterOff = await call('POST', '/prepare', {
      sessionId: 's1',
      messageId: 'm3',
      text: '你好。',
    })
    assert.equal(afterOff.status, 403)
    assert.equal(afterOff.json.error.code, 'session_off')
  })
})

test('key routes never echo the secret and gate Doubao readiness', async () => {
  const secret = 'sk-test-SECRET-1234567890'
  await withServer(async ({ call }) => {
    await call('PUT', '/settings', { allowedWorkspaces: [WORKSPACE_A] })
    await call('POST', '/consent', {})

    const setKey = await call('POST', '/key', { action: 'set', key: secret })
    assert.equal(setKey.status, 200)
    assert.equal(setKey.text.includes(secret), false)
    assert.equal(setKey.json.configured, true)

    const settings = await call('GET', '/settings')
    assert.equal(settings.text.includes(secret), false)
    assert.equal(settings.json.configured, true)
    assert.equal(settings.json.credentialsAvailable, true)

    const doubao = await call('PUT', '/settings', { provider: 'doubao' })
    assert.equal(doubao.status, 200)
    assert.equal(doubao.json.settings.provider, 'doubao')
    assert.equal(doubao.json.settings.voice, 'ICL_uranus_zh_female_ruanmengtuanzi_tob')
    assert.equal(doubao.json.settings.providerReady, true)
    assert.equal(doubao.json.settings.voices.length, 3)

    const boot = await call('GET', '/bootstrap?sessionId=s1')
    assert.equal(boot.json.provider.id, 'doubao')
    assert.equal(boot.json.provider.ready, true)

    const voices = await call('GET', '/voices?provider=sapi')
    assert.equal(voices.json.items.length, 2)

    const preview = await call('POST', '/preview', {
      provider: 'sapi',
      text: '**试听**文本。',
    })
    assert.equal(preview.status, 200)
    assert.equal(preview.json.mime, 'audio/wav')
    assert.ok(preview.json.audioBase64.length > 100)

    const cleared = await call('POST', '/key', { action: 'clear' })
    assert.equal(cleared.status, 200)
    assert.equal(cleared.json.configured, false)

    const blocked = await call('POST', '/session-toggle', { sessionId: 's1', enabled: true })
    assert.equal(blocked.status, 409)
    assert.equal(blocked.json.error.code, 'provider_not_configured')

    const diagnose = await call('POST', '/diagnose', {})
    assert.equal(diagnose.status, 200)
    assert.equal(diagnose.json.provider, 'doubao')
    assert.equal(diagnose.json.doubao.ok, false)
    assert.equal(diagnose.json.sapi.ok, true)
    assert.equal(diagnose.text.includes(secret), false)
  })
})

test('cross-site requests are rejected (403) and change no state', async () => {
  await withServer(async ({ call, rawCall, app, dir }) => {
    const evilOrigin = { origin: 'http://evil.example' }
    // Seed an existing settings file so "unchanged" is a real byte comparison.
    await app.settingsStore.update((current) => ({
      ...current,
      allowedWorkspaces: [WORKSPACE_A],
    }))
    const settingsFile = path.join(dir, 'settings.json')
    const stateFile = path.join(dir, 'state.json')
    const beforeSettingsFile = await fs.readFile(settingsFile, 'utf8').catch(() => null)
    const beforeStateFile = await fs.readFile(stateFile, 'utf8').catch(() => null)

    const keyAttempt = await rawCall('POST', '/key', {
      headers: evilOrigin,
      body: { action: 'set', key: 'sk-cross-site-SECRET-123456' },
    })
    assert.equal(keyAttempt.status, 403)
    assert.equal(keyAttempt.json.error.code, 'forbidden')
    assert.equal(keyAttempt.text.includes('SECRET'), false)

    const settingsAttempt = await rawCall('PUT', '/settings', {
      headers: evilOrigin,
      body: { provider: 'doubao' },
    })
    assert.equal(settingsAttempt.status, 403)
    assert.equal(settingsAttempt.json.error.code, 'forbidden')

    const previewAttempt = await rawCall('POST', '/preview', {
      headers: evilOrigin,
      body: { provider: 'sapi', text: '这是跨站试听文本。' },
    })
    assert.equal(previewAttempt.status, 403)
    assert.equal(previewAttempt.json.error.code, 'forbidden')

    const consentAttempt = await rawCall('POST', '/consent', {
      headers: evilOrigin,
      body: {},
    })
    assert.equal(consentAttempt.status, 403)
    assert.equal(consentAttempt.json.error.code, 'forbidden')

    const toggleAttempt = await rawCall('POST', '/session-toggle', {
      headers: evilOrigin,
      body: { sessionId: 's1', enabled: true },
    })
    assert.equal(toggleAttempt.status, 403)
    assert.equal(toggleAttempt.json.error.code, 'forbidden')

    // Nothing was written by the rejected requests.
    const settings = await call('GET', '/settings')
    assert.equal(settings.status, 200)
    assert.equal(settings.json.provider, 'sapi')
    assert.equal(settings.json.configured, false)
    assert.equal(settings.text.includes('SECRET'), false)

    const [settingsState, sessionState, boot] = await Promise.all([
      app.settingsStore.read(),
      app.stateStore.read(),
      call('GET', '/bootstrap?sessionId=s1'),
    ])
    assert.equal(settingsState.consentAt, null)
    assert.equal(sessionState.sessions.s1, undefined)
    assert.equal(boot.json.consentRequired, true)
    assert.equal(boot.json.session.enabled, false)
    assert.deepEqual(settingsState.allowedWorkspaces, [WORKSPACE_A])

    // Byte-for-byte: neither file changed (state.json was never created).
    assert.equal(await fs.readFile(settingsFile, 'utf8'), beforeSettingsFile)
    assert.equal(
      await fs.readFile(stateFile, 'utf8').catch(() => null),
      beforeStateFile,
    )
  })
})

test('text/plain /session-toggle is rejected with 415 and changes no state', async () => {
  await withServer(async ({ rawCall, app, dir }) => {
    const stateFile = path.join(dir, 'state.json')
    const beforeStateFile = await fs.readFile(stateFile, 'utf8').catch(() => null)

    const attempted = await rawCall('POST', '/session-toggle', {
      headers: { 'content-type': 'text/plain' },
      body: '{"sessionId":"s1","enabled":true}',
    })
    assert.equal(attempted.status, 415)
    assert.equal(attempted.json.error.code, 'unsupported_media_type')

    const state = await app.stateStore.read()
    assert.equal(state.sessions.s1, undefined)
    assert.equal(
      await fs.readFile(stateFile, 'utf8').catch(() => null),
      beforeStateFile,
    )
  })
})

test('invalid requests get stable public errors', async () => {
  await withServer(async ({ call }) => {
    const missing = await call('GET', '/bootstrap')
    assert.equal(missing.status, 400)
    assert.equal(missing.json.error.code, 'bad_request')

    const unknown = await call('GET', '/nope')
    assert.equal(unknown.status, 404)
    assert.equal(unknown.json.error.code, 'not_found')

    // No CORS intent: preflight is explicitly refused rather than 404.
    const preflight = await call('OPTIONS', '/settings')
    assert.equal(preflight.status, 405)
    assert.equal(preflight.json.error.code, 'method_not_allowed')

    const malformed = await call('POST', '/session-toggle', undefined, '{oops')
    assert.equal(malformed.status, 400)
    assert.equal(malformed.json.error.code, 'bad_request')

    const badToggle = await call('POST', '/session-toggle', { sessionId: 's1', enabled: 'yes' })
    assert.equal(badToggle.status, 400)
    assert.equal(badToggle.json.error.code, 'bad_request')

    const badProvider = await call('PUT', '/settings', { provider: 'nope' })
    assert.equal(badProvider.status, 400)
    assert.equal(badProvider.json.error.code, 'bad_request')

    const badVoice = await call('PUT', '/settings', { voice: 'Not Installed Voice' })
    assert.equal(badVoice.status, 400)
    assert.equal(badVoice.json.error.code, 'bad_voice')

    const tooLong = await call('POST', '/prepare', {
      sessionId: 's1',
      text: '字'.repeat(5001),
    })
    assert.equal(tooLong.status, 400)
    assert.equal(tooLong.json.error.code, 'too_long')
  })
})
