import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createApp } from '../index.js'
import {
  buildTrustedHosts,
  isTrustedApiRequest,
  trustedHostsFromContext,
} from '../src/http-guard.js'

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

function fakeReq(headers) {
  return { headers }
}

// ── pure predicate ─────────────────────────────────────────────────────────

test('guard: loopback Host with no origin is trusted', () => {
  assert.equal(isTrustedApiRequest(fakeReq({ host: '127.0.0.1:4321' }), []), true)
  assert.equal(isTrustedApiRequest(fakeReq({ host: 'localhost:4321' }), []), true)
  assert.equal(isTrustedApiRequest(fakeReq({ host: '127.8.9.10:80' }), []), true)
  assert.equal(isTrustedApiRequest(fakeReq({ host: '[::1]:4321' }), []), true)
})

test('guard: same-origin loopback Origin is trusted', () => {
  assert.equal(
    isTrustedApiRequest(
      fakeReq({ host: '127.0.0.1:4321', origin: 'http://127.0.0.1:4321' }),
      [],
    ),
    true,
  )
  assert.equal(
    isTrustedApiRequest(fakeReq({ host: 'localhost:4321', origin: 'http://localhost:4321' }), []),
    true,
  )
})

test('guard: foreign origin, foreign host, cross-site, or missing host is rejected', () => {
  assert.equal(
    isTrustedApiRequest(
      fakeReq({ host: '127.0.0.1:4321', origin: 'http://evil.example' }),
      [],
    ),
    false,
  )
  assert.equal(isTrustedApiRequest(fakeReq({ host: 'evil.example:4321' }), []), false)
  assert.equal(
    isTrustedApiRequest(fakeReq({ host: '127.0.0.1:4321', 'sec-fetch-site': 'cross-site' }), []),
    false,
  )
  assert.equal(isTrustedApiRequest(fakeReq({}), []), false)
  assert.equal(isTrustedApiRequest(fakeReq({ host: '' }), []), false)
})

test('guard: Origin "null" (file://) is rejected exactly like the reference', () => {
  assert.equal(
    isTrustedApiRequest(fakeReq({ host: '127.0.0.1:4321', origin: 'null' }), []),
    false,
  )
})

test('guard: trusted non-loopback Host with same-origin Origin is trusted', () => {
  const hosts = buildTrustedHosts(['desk.example:7777'])
  assert.deepEqual(hosts, ['desk.example:7777'])
  assert.equal(
    isTrustedApiRequest(
      fakeReq({ host: 'desk.example:7777', origin: 'http://desk.example:7777' }),
      hosts,
    ),
    true,
  )
  assert.equal(
    isTrustedApiRequest(
      fakeReq({ host: 'desk.example:7777', origin: 'http://other.example:7777' }),
      hosts,
    ),
    false,
  )
  // Invalid entries are ignored, never thrown at request time.
  assert.deepEqual(buildTrustedHosts(['not a host', 'https://x/y']), [])
})

test('guard: trustedHosts are read best-effort from ctx webStartup', () => {
  const ctx = { get: (name) => (name === 'webStartup' ? { trustedHosts: ['a.example:1'] } : null) }
  assert.deepEqual(trustedHostsFromContext(ctx), ['a.example:1'])
  assert.deepEqual(trustedHostsFromContext(null), [])
  assert.deepEqual(trustedHostsFromContext({ get: () => { throw new Error('not ready') } }), [])
})

test('guard: the host bind origin joins trustedHosts (getOrigin, then host/port)', () => {
  const fromOrigin = {
    get: (name) =>
      name === 'webServer'
        ? { getOrigin: () => 'http://192.168.1.10:60006' }
        : name === 'webStartup'
          ? { trustedHosts: [] }
          : null,
  }
  assert.deepEqual(trustedHostsFromContext(fromOrigin), ['192.168.1.10:60006'])

  // Before listen() binds (or without a URL form), fall back to host + port.
  const preBind = {
    get: (name) =>
      name === 'webServer'
        ? {
            getOrigin() {
              throw new Error('origin read before the listener bound a port')
            },
            host: '192.168.1.10',
            port: 60006,
          }
        : name === 'webStartup'
          ? { trustedHosts: [], host: '192.168.1.10', port: 60006 }
          : null,
  }
  assert.deepEqual(trustedHostsFromContext(preBind), ['192.168.1.10:60006'])

  // No web services: documented loopback-only fallback.
  assert.deepEqual(trustedHostsFromContext({ get: () => undefined }), [])
})

// ── HTTP integration ───────────────────────────────────────────────────────

async function startApp(extra = {}, ctx = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tts-guard-'))
  const secretState = { key: null }
  const app = createApp(
    ctx,
    {
      dataDir: dir,
      credentialsPort: {
        available: true,
        async status() {
          return { available: true, configured: Boolean(secretState.key) }
        },
        async readKey() {
          return secretState.key
        },
        async setKey(value) {
          secretState.key = value
        },
        async clearKey() {
          secretState.key = null
        },
      },
      workspaceRegistry: {
        list() {
          return []
        },
        async resolveByPath() {
          return null
        },
      },
      sessionCwd: () => null,
      sapiRunner,
      ...extra,
    },
  )
  const server = createServer((req, res) => app.handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const origin = `http://127.0.0.1:${port}`
  async function close() {
    await new Promise((resolve) => server.close(resolve))
    await fs.rm(dir, { recursive: true, force: true })
  }
  return { app, port, origin, secretState, close }
}

/** Raw HTTP so Host / Origin / sec-fetch-site can be controlled exactly. */
function rawRequest(port, { method = 'GET', path: apiPath, headers = {}, body, setHost = true }) {
  const hasHost = Object.keys(headers).some((key) => key.toLowerCase() === 'host')
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method,
        path: apiPath,
        headers,
        setHost: setHost && !hasHost,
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
    if (body !== undefined) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body))
    }
    req.end()
  })
}

const apiPath = '/dsh-tts-api/settings'

test('http: same-origin loopback POST JSON is allowed', async () => {
  const server = await startApp()
  try {
    const headers = {
      host: `127.0.0.1:${server.port}`,
      origin: server.origin,
      'content-type': 'application/json',
    }
    const consent = await rawRequest(server.port, {
      method: 'POST',
      path: '/dsh-tts-api/consent',
      headers,
      body: {},
    })
    assert.equal(consent.status, 200)
    assert.equal(consent.json.ok, true)
    assert.ok(consent.json.consentAt)
  } finally {
    await server.close()
  }
})

test('http: foreign Origin is rejected before the body is used (403)', async () => {
  const server = await startApp()
  try {
    const attempted = await rawRequest(server.port, {
      method: 'POST',
      path: '/dsh-tts-api/key',
      headers: {
        host: `127.0.0.1:${server.port}`,
        origin: 'http://evil.example',
        'content-type': 'application/json',
      },
      body: { action: 'set', key: 'sk-evil-SECRET-123456' },
    })
    assert.equal(attempted.status, 403)
    assert.deepEqual(attempted.json, {
      ok: false,
      error: { code: 'forbidden', message: 'forbidden' },
    })
    assert.equal(server.secretState.key, null)
  } finally {
    await server.close()
  }
})

test('http: foreign Host is rejected (403) and settings stay unchanged', async () => {
  const server = await startApp()
  try {
    const attempted = await rawRequest(server.port, {
      method: 'PUT',
      path: '/dsh-tts-api/settings',
      headers: {
        host: 'evil.example:9999',
        'content-type': 'application/json',
      },
      body: { provider: 'doubao' },
    })
    assert.equal(attempted.status, 403)
    assert.equal(attempted.json.error.code, 'forbidden')

    const settings = await rawRequest(server.port, { path: apiPath })
    assert.equal(settings.status, 200)
    assert.equal(settings.json.provider, 'sapi')
  } finally {
    await server.close()
  }
})

test('http: sec-fetch-site cross-site is rejected (403)', async () => {
  const server = await startApp()
  try {
    const attempted = await rawRequest(server.port, {
      method: 'POST',
      path: '/dsh-tts-api/preview',
      headers: {
        host: `127.0.0.1:${server.port}`,
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/json',
      },
      body: { provider: 'sapi', text: '你好。' },
    })
    assert.equal(attempted.status, 403)
    assert.equal(attempted.json.error.code, 'forbidden')
  } finally {
    await server.close()
  }
})

test('http: missing Host is rejected (403)', async () => {
  const server = await startApp()
  try {
    // Node's HTTP/1.1 parser rejects a missing Host before the route handler,
    // so drive the handler directly to exercise our own fence.
    const res = {
      statusCode: 0,
      headers: {},
      writableEnded: false,
      setHeader(name, value) {
        this.headers[name] = value
      },
      end(body) {
        this.body = body
        this.writableEnded = true
      },
    }
    await server.app.handler(
      {
        method: 'POST',
        url: '/dsh-tts-api/key',
        headers: { 'content-type': 'application/json' },
      },
      res,
    )
    assert.equal(res.statusCode, 403)
    assert.deepEqual(JSON.parse(res.body), {
      ok: false,
      error: { code: 'forbidden', message: 'forbidden' },
    })
    assert.equal(server.secretState.key, null)
  } finally {
    await server.close()
  }
})

test('http: text/plain POST is rejected with 415', async () => {
  const server = await startApp()
  try {
    const attempted = await rawRequest(server.port, {
      method: 'POST',
      path: '/dsh-tts-api/key',
      headers: {
        host: `127.0.0.1:${server.port}`,
        'content-type': 'text/plain',
      },
      body: '{"action":"set","key":"sk-textplain-123456"}',
    })
    assert.equal(attempted.status, 415)
    assert.equal(attempted.json.error.code, 'unsupported_media_type')
    assert.equal(server.secretState.key, null)
  } finally {
    await server.close()
  }
})

test('http: application/json with charset is accepted', async () => {
  const server = await startApp()
  try {
    const consent = await rawRequest(server.port, {
      method: 'POST',
      path: '/dsh-tts-api/consent',
      headers: {
        host: `127.0.0.1:${server.port}`,
        'content-type': 'application/json; charset=utf-8',
      },
      body: '{}',
    })
    assert.equal(consent.status, 200)
    assert.equal(consent.json.ok, true)
  } finally {
    await server.close()
  }
})

test('http: a trustedHosts non-loopback Host with same-origin Origin is allowed', async () => {
  const server = await startApp({ trustedHosts: ['desk.example:7777'] })
  try {
    const settings = await rawRequest(server.port, {
      path: apiPath,
      headers: {
        host: 'desk.example:7777',
        origin: 'http://desk.example:7777',
      },
    })
    assert.equal(settings.status, 200)
    assert.equal(settings.json.ok, true)
  } finally {
    await server.close()
  }
})

test('http: the host webServer origin is accepted while foreign Hosts stay 403', async () => {
  const ctx = {
    get(name) {
      if (name === 'webServer') return { getOrigin: () => 'http://192.168.1.10:60006' }
      if (name === 'webStartup') return { trustedHosts: [] }
      return null
    },
  }
  const server = await startApp({}, ctx)
  try {
    // The Host's own non-loopback bind origin is allowed (same-origin Origin).
    const own = await rawRequest(server.port, {
      path: apiPath,
      headers: {
        host: '192.168.1.10:60006',
        origin: 'http://192.168.1.10:60006',
      },
    })
    assert.equal(own.status, 200)
    assert.equal(own.json.ok, true)

    // An unrelated Host is still rejected fail-closed.
    const foreign = await rawRequest(server.port, {
      path: apiPath,
      headers: { host: 'evil.example:60006', origin: 'http://evil.example:60006' },
    })
    assert.equal(foreign.status, 403)
    assert.equal(foreign.json.error.code, 'forbidden')

    // Default loopback traffic is unchanged.
    const loopback = await rawRequest(server.port, { path: apiPath })
    assert.equal(loopback.status, 200)
  } finally {
    await server.close()
  }
})
