import { test } from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  atomicWriteJson,
  createSettingsStore,
  defaultSettings,
  normalizeSettings,
  readSettings,
  settingsPath,
  writeSettings,
} from '../src/config.js'
import {
  MAX_AGE_MS,
  isSessionEnabled,
  normalizeState,
  readState,
  withSessionEnabled,
  writeState,
} from '../src/state.js'
import {
  DOUBAO_CREDENTIAL_KEY,
  createCredentialPort,
  credentialValue,
  isValidKeyString,
} from '../src/credentials.js'

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tts-test-'))
}

test('settings normalize drops unknown fields including keys', () => {
  const raw = {
    provider: 'doubao',
    voice: '  zh_female_x  ',
    rate: 99,
    allowedWorkspaces: ['C:\\ws\\a', 'c:/ws/a/', '', 42, 'D:\\ws\\b'],
    consentAt: '2026-01-02T03:04:05.000Z',
    key: 'SECRET',
    apiKey: 'SECRET',
    token: 'SECRET',
  }
  const settings = normalizeSettings(raw)
  assert.equal(settings.provider, 'doubao')
  assert.equal(settings.voice, 'zh_female_x')
  assert.equal(settings.rate, 10)
  assert.deepEqual(settings.allowedWorkspaces, ['C:\\ws\\a', 'D:\\ws\\b'])
  assert.equal(settings.consentAt, '2026-01-02T03:04:05.000Z')
  const json = JSON.stringify(settings)
  assert.equal(json.includes('SECRET'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(settings, 'key'), false)
})

test('settings normalize falls back safely', () => {
  const settings = normalizeSettings({
    provider: 'evil',
    rate: 'nope',
    consentAt: 'not-a-date',
    allowedWorkspaces: 'nope',
  })
  assert.deepEqual(settings, defaultSettings())
})

test('settings read/write round-trips atomically and leaves no tmp files', async () => {
  const dir = await tempDir()
  try {
    const saved = await writeSettings(dir, {
      provider: 'sapi',
      voice: 'Microsoft Huihui Desktop',
      allowedWorkspaces: ['C:\\ws\\a'],
      consentAt: '2026-01-01T00:00:00.000Z',
    })
    assert.equal(saved.provider, 'sapi')
    const loaded = await readSettings(dir)
    assert.deepEqual(loaded, saved)
    const entries = await fs.readdir(dir)
    assert.deepEqual(entries, ['settings.json'])
    const body = await fs.readFile(settingsPath(dir), 'utf8')
    assert.equal(body.includes('SECRET'), false)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('missing or corrupt settings files read as defaults', async () => {
  const dir = await tempDir()
  try {
    assert.deepEqual(await readSettings(dir), defaultSettings())
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'settings.json'), '{not json', 'utf8')
    assert.deepEqual(await readSettings(dir), defaultSettings())
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('settings store serializes read-modify-write updates', async () => {
  const dir = await tempDir()
  try {
    const store = createSettingsStore(dir)
    await Promise.all(
      ['C:\\ws\\a', 'C:\\ws\\b', 'C:\\ws\\c', 'C:\\ws\\d', 'C:\\ws\\e'].map((workspace) =>
        store.update((current) => ({
          ...current,
          allowedWorkspaces: [...current.allowedWorkspaces, workspace],
        })),
      ),
    )
    const settings = await store.read()
    assert.equal(settings.allowedWorkspaces.length, 5)
    assert.equal(new Set(settings.allowedWorkspaces.map((item) => item.toLowerCase())).size, 5)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('atomicWriteJson writes a complete JSON document', async () => {
  const dir = await tempDir()
  try {
    const file = path.join(dir, 'nested', 'x.json')
    await atomicWriteJson(file, { a: 1, b: '二' })
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'))
    assert.deepEqual(parsed, { a: 1, b: '二' })
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('state keeps only recent enabled sessions', () => {
  const now = Date.parse('2026-06-01T00:00:00.000Z')
  const recent = new Date(now - 1000).toISOString()
  const old = new Date(now - MAX_AGE_MS - 1000).toISOString()
  const state = normalizeState(
    {
      version: 1,
      sessions: {
        s1: { enabled: true, updatedAt: recent },
        s2: { enabled: true, updatedAt: old },
        s3: { enabled: false, updatedAt: recent },
        s4: { enabled: true, updatedAt: 'bad' },
        s5: { enabled: true },
      },
    },
    now,
  )
  assert.deepEqual(Object.keys(state.sessions), ['s1'])
  assert.equal(isSessionEnabled(state, 's1'), true)
  assert.equal(isSessionEnabled(state, 's2'), false)
  assert.equal(isSessionEnabled(state, 's3'), false)
})

test('withSessionEnabled enables and disables without mutating input', () => {
  const before = { version: 1, sessions: {} }
  const enabled = withSessionEnabled(before, 's1', true, '2026-06-01T00:00:00.000Z')
  assert.equal(enabled.sessions.s1.enabled, true)
  assert.deepEqual(before.sessions, {})
  const disabled = withSessionEnabled(enabled, 's1', false)
  assert.equal(isSessionEnabled(disabled, 's1'), false)
  const emptyId = withSessionEnabled(enabled, '', true)
  assert.equal(isSessionEnabled(emptyId, ''), false)
})

test('state read/write round-trips', async () => {
  const dir = await tempDir()
  try {
    const nowIso = new Date().toISOString()
    await writeState(dir, withSessionEnabled(undefined, 's1', true, nowIso))
    const loaded = await readState(dir)
    assert.equal(isSessionEnabled(loaded, 's1'), true)
    assert.equal(loaded.sessions.s1.updatedAt, nowIso)
    const entries = await fs.readdir(dir)
    assert.deepEqual(entries, ['state.json'])
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('credential helpers accept only api-key records and sane key strings', () => {
  assert.equal(credentialValue({ kind: 'api-key', key: '  abcdefgh  ' }), 'abcdefgh')
  assert.equal(credentialValue({ record: { kind: 'api-key', key: 'abcdefgh' } }), 'abcdefgh')
  assert.equal(credentialValue({ kind: 'oauth', key: 'abcdefgh' }), null)
  assert.equal(credentialValue({ kind: 'api-key', key: '   ' }), null)
  assert.equal(isValidKeyString('abcdefgh'), true)
  assert.equal(isValidKeyString('short'), false)
  assert.equal(isValidKeyString('has space in key'), false)
  assert.equal(isValidKeyString('has\nnewline'), false)
  assert.equal(isValidKeyString('x'.repeat(4097)), false)
  assert.equal(isValidKeyString(12345678), false)
})

test('credential port uses the documented owner/id record key', async () => {
  const records = new Map()
  const seen = []
  const service = {
    credentialKey(owner, id) {
      return `${owner}/${id}`
    },
    async readRecord(key) {
      seen.push(key)
      return records.get(key)
    },
    async modifyRecord(key, mutate) {
      seen.push(key)
      const next = mutate(records.get(key))
      if (next !== undefined) records.set(key, next)
    },
    async deleteRecord(key) {
      seen.push(key)
      records.delete(key)
    },
  }
  const port = createCredentialPort(service)
  assert.equal(port.available, true)
  assert.deepEqual(await port.status(), { available: true, configured: false })
  await port.setKey('sk-test-abcdefgh')
  assert.equal(records.get(DOUBAO_CREDENTIAL_KEY).kind, 'api-key')
  assert.equal(await port.readKey(), 'sk-test-abcdefgh')
  assert.equal((await port.status()).configured, true)
  await port.clearKey()
  assert.equal((await port.status()).configured, false)
  assert.ok(seen.length > 0)
  for (const key of seen) assert.equal(key, DOUBAO_CREDENTIAL_KEY)

  const literalPort = createCredentialPort({
    async readRecord(key) {
      return records.get(key)
    },
    async modifyRecord() {},
  })
  assert.deepEqual(await literalPort.status(), { available: true, configured: false })
})
