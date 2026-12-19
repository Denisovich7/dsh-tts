/**
 * Doubao Key storage through ctx.credentials only.
 * The key value is read on the host at synthesis time and never returned,
 * logged, or persisted in settings.json.
 */

import { TtsError } from './errors.js'

export const DOUBAO_CREDENTIAL_KEY = 'dsh-tts/doubao'

/**
 * credentialKey('dsh-tts', 'doubao') is the documented `<owner>/<id>` form.
 * Prefer the service helper when exposed; the literal keeps the port usable
 * with the plain record API documented by dsh-credentials.
 */
function resolveCredentialKey(service) {
  try {
    if (service && typeof service.credentialKey === 'function') {
      const key = service.credentialKey('dsh-tts', 'doubao')
      if (typeof key === 'string' && key) return key
    }
  } catch {
    // fall through to the documented literal form
  }
  return DOUBAO_CREDENTIAL_KEY
}

function unwrapRecord(value) {
  if (!value || typeof value !== 'object') return null
  if (value.record && typeof value.record === 'object') return value.record
  return value
}

export function credentialValue(record) {
  const raw = unwrapRecord(record)
  if (!raw || raw.kind !== 'api-key') return null
  return typeof raw.key === 'string' && raw.key.trim() ? raw.key.trim() : null
}

export function isValidKeyString(key) {
  if (typeof key !== 'string') return false
  const value = key.trim()
  if (value.length < 8 || value.length > 4096) return false
  for (const char of value) {
    const code = char.codePointAt(0)
    if (code <= 0x20 || code === 0x7f) return false
  }
  return true
}

/**
 * Small port over the DSH credential service so routes stay testable.
 * @param {object|null|undefined} service ctx.credentials
 */
export function createCredentialPort(service) {
  const usable =
    Boolean(service) &&
    typeof service.readRecord === 'function' &&
    typeof service.modifyRecord === 'function'
  const credentialKey = usable ? resolveCredentialKey(service) : DOUBAO_CREDENTIAL_KEY

  return {
    available: usable,
    /** @returns {Promise<{available:boolean,configured:boolean,reason?:string}>} */
    async status() {
      if (!usable) return { available: false, configured: false, reason: 'unsupported' }
      try {
        const record = await service.readRecord(credentialKey)
        return { available: true, configured: credentialValue(record) !== null }
      } catch {
        return { available: true, configured: false, reason: 'read_failed' }
      }
    },
    /** Host-internal read. Never expose this result through the HTTP API. */
    async readKey() {
      if (!usable) return null
      try {
        const record = await service.readRecord(credentialKey)
        return credentialValue(record)
      } catch {
        return null
      }
    },
    async setKey(key) {
      if (!usable) {
        throw new TtsError('provider_not_configured', {
          message: 'credential storage is not available in this profile',
        })
      }
      if (!isValidKeyString(key)) {
        throw new TtsError('bad_request', { message: 'invalid API key shape' })
      }
      const value = key.trim()
      await service.modifyRecord(credentialKey, () => ({ kind: 'api-key', key: value }))
      return { configured: true }
    },
    async clearKey() {
      if (!usable) return { configured: false }
      if (typeof service.deleteRecord !== 'function') {
        // Writing a blank key would be rejected by assertStorableApiKey and
        // leave the real key in place, so report an explicit unsupported
        // operation instead of silently "succeeding".
        throw new TtsError('provider_not_configured', {
          message: 'credential store does not support clearing (no deleteRecord)',
        })
      }
      await service.deleteRecord(credentialKey)
      return { configured: false }
    },
  }
}

export function credentialsFromCtx(ctx) {
  if (!ctx) return null
  try {
    if (ctx.credentials) return ctx.credentials
    if (typeof ctx.get === 'function') return ctx.get('credentials') || null
  } catch {
    return null
  }
  return null
}
