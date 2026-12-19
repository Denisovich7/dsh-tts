/**
 * Redacting logger. Callers pass short structured fields only; anything that
 * looks like a secret (key/token/authorization) or any long string (assistant
 * text) is dropped before it reaches the host logger or console.
 */

const SECRET_FIELD = /key|token|secret|authorization|password|credential/i
const MAX_FIELD_LENGTH = 120

function redactValue(value, depth) {
  if (depth > 2) return '[depth]'
  if (typeof value === 'string') {
    return value.length > MAX_FIELD_LENGTH ? `[string:${value.length}]` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value
  if (Array.isArray(value)) return value.slice(0, 8).map((item) => redactValue(item, depth + 1))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (SECRET_FIELD.test(key)) continue
      out[key] = redactValue(item, depth + 1)
    }
    return out
  }
  return String(value)
}

export function redactFields(fields) {
  if (!fields || typeof fields !== 'object') return undefined
  return redactValue(fields, 0)
}

/**
 * @param {{info?: Function, warn?: Function, error?: Function, debug?: Function}} [base] host logger
 */
export function createLogger(base) {
  const sink = (level) => (event, fields) => {
    const payload = redactFields(fields)
    const line = payload === undefined ? `[dsh-tts] ${event}` : `[dsh-tts] ${event} ${safeJson(payload)}`
    const fn = base && typeof base[level] === 'function' ? base[level] : null
    if (fn) {
      try {
        fn.call(base, line)
        return
      } catch {
        // fall through to console
      }
    }
    const consoleFn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
    consoleFn(line)
  }
  return {
    debug: sink('debug'),
    info: sink('info'),
    warn: sink('warn'),
    error: sink('error'),
  }
}

function safeJson(value) {
  try {
    return JSON.stringify(value)
  } catch {
    return '[unserializable]'
  }
}
