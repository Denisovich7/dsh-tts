/**
 * state.json: per-session read-aloud switches. Absence = off.
 * Entries untouched for 90 days are pruned. Writes are tmp + rename.
 */

import { promises as fs } from 'node:fs'
import { atomicWriteJson, statePath } from './config.js'

export const STATE_VERSION = 1
export const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000

export function defaultState() {
  return { version: STATE_VERSION, sessions: {} }
}

/**
 * @param {unknown} raw parsed JSON
 * @param {number} [now] epoch ms for pruning
 */
export function normalizeState(raw, now = Date.now()) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const sessions = {}
  if (input.sessions && typeof input.sessions === 'object') {
    for (const [sessionId, entry] of Object.entries(input.sessions)) {
      if (!sessionId || !entry || typeof entry !== 'object') continue
      if (entry.enabled !== true) continue
      const updated = Date.parse(entry.updatedAt)
      if (!Number.isFinite(updated) || now - updated > MAX_AGE_MS) continue
      sessions[sessionId] = { enabled: true, updatedAt: new Date(updated).toISOString() }
    }
  }
  return { version: STATE_VERSION, sessions }
}

export function isSessionEnabled(state, sessionId) {
  return Boolean(
    state && state.sessions && sessionId && state.sessions[sessionId]?.enabled === true,
  )
}

/** Pure next-state helper: enabling writes an entry, disabling removes it. */
export function withSessionEnabled(state, sessionId, enabled, nowIso = new Date().toISOString()) {
  const next = normalizeState({ ...(state || {}), sessions: { ...(state?.sessions || {}) } }, Date.parse(nowIso) || Date.now())
  if (typeof sessionId !== 'string' || !sessionId) return next
  if (enabled) {
    next.sessions[sessionId] = { enabled: true, updatedAt: nowIso }
  } else {
    delete next.sessions[sessionId]
  }
  return next
}

export async function readState(dataDir) {
  try {
    const text = await fs.readFile(statePath(dataDir), 'utf8')
    return normalizeState(JSON.parse(text))
  } catch {
    return defaultState()
  }
}

export async function writeState(dataDir, state) {
  const normalized = normalizeState(state)
  await atomicWriteJson(statePath(dataDir), normalized)
  return normalized
}

export function createStateStore(dataDir) {
  let tail = Promise.resolve()
  return {
    read: () => readState(dataDir),
    update(mutate) {
      const run = tail.then(async () => {
        const current = await readState(dataDir)
        const next = await mutate(current)
        return writeState(dataDir, next)
      })
      tail = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
  }
}
