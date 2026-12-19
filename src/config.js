/**
 * settings.json: provider, voice, allowed workspaces, consent timestamp.
 * Never contains a credential. Writes are tmp + rename.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { canonicalPathKey } from './workspaces.js'

export const PROVIDERS = ['sapi', 'doubao']
export const SETTINGS_VERSION = 1

export function defaultSettings() {
  return {
    version: SETTINGS_VERSION,
    provider: 'sapi',
    voice: '',
    rate: 0,
    allowedWorkspaces: [],
    consentAt: null,
  }
}

export function resolveDshHome(options = {}) {
  if (options.dshHome) return options.dshHome
  if (process.env.DSH_HOME) return process.env.DSH_HOME
  return path.join(os.homedir(), '.dsh')
}

export function resolveDataDir(options = {}) {
  if (options.dataDir) return options.dataDir
  return path.join(resolveDshHome(options), 'dsh-tts')
}

export function settingsPath(dataDir) {
  return path.join(dataDir, 'settings.json')
}

export function statePath(dataDir) {
  return path.join(dataDir, 'state.json')
}

function normalizeProvider(value) {
  return PROVIDERS.includes(value) ? value : 'sapi'
}

function normalizeVoice(value) {
  return typeof value === 'string' ? value.trim().slice(0, 256) : ''
}

function normalizeRate(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(10, Math.max(-10, Math.round(n)))
}

function normalizeConsentAt(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

/**
 * Coerce arbitrary parsed JSON into a valid settings object.
 * Unknown fields are dropped so a Key can never ride in through settings.
 */
export function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const seen = new Set()
  const allowedWorkspaces = []
  const workspaces = Array.isArray(input.allowedWorkspaces) ? input.allowedWorkspaces : []
  for (const entry of workspaces) {
    if (typeof entry !== 'string') continue
    const trimmed = entry.trim()
    const key = canonicalPathKey(trimmed)
    if (!key || seen.has(key)) continue
    seen.add(key)
    allowedWorkspaces.push(trimmed)
  }
  return {
    version: SETTINGS_VERSION,
    provider: normalizeProvider(input.provider),
    voice: normalizeVoice(input.voice),
    rate: normalizeRate(input.rate),
    allowedWorkspaces,
    consentAt: normalizeConsentAt(input.consentAt),
  }
}

/** Serialize JSON atomically; the temp file lives beside the target. */
export async function atomicWriteJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  const body = `${JSON.stringify(value, null, 2)}\n`
  try {
    await fs.writeFile(tmp, body, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(tmp, file)
    try {
      await fs.chmod(file, 0o600)
    } catch {
      // Windows may ignore POSIX modes; the write itself already succeeded.
    }
  } catch (error) {
    try {
      await fs.unlink(tmp)
    } catch {
      // best effort
    }
    throw error
  }
}

export async function readSettings(dataDir) {
  try {
    const text = await fs.readFile(settingsPath(dataDir), 'utf8')
    return normalizeSettings(JSON.parse(text))
  } catch {
    return defaultSettings()
  }
}

export async function writeSettings(dataDir, settings) {
  const normalized = normalizeSettings(settings)
  await atomicWriteJson(settingsPath(dataDir), normalized)
  return normalized
}

/** Read-modify-write store serialized through a promise chain. */
export function createSettingsStore(dataDir) {
  let tail = Promise.resolve()
  return {
    read: () => readSettings(dataDir),
    update(mutate) {
      const run = tail.then(async () => {
        const current = await readSettings(dataDir)
        const next = await mutate(current)
        return writeSettings(dataDir, next)
      })
      tail = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
  }
}
