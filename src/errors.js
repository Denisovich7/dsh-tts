/**
 * Shared error type and the public error-code table.
 * Messages returned to the client never contain provider payloads, keys or
 * assistant text; they are fixed English strings (the client localizes codes).
 */

const STATUS = {
  forbidden: 403,
  unsupported_media_type: 415,
  workspace_not_enabled: 403,
  session_off: 403,
  consent_required: 403,
  provider_not_configured: 409,
  bad_voice: 400,
  empty_text: 400,
  too_long: 400,
  auth: 502,
  quota: 502,
  rate_limited: 429,
  empty_audio: 502,
  synth_failed: 502,
  play_failed: 500,
  bad_request: 400,
  not_found: 404,
  internal: 500,
}

const MESSAGE = {
  forbidden: 'Forbidden.',
  unsupported_media_type: 'Content-Type must be application/json.',
  workspace_not_enabled: 'This workspace is not enabled for read-aloud.',
  session_off: 'Read-aloud is off for this session.',
  consent_required: 'Read-aloud consent has not been given yet.',
  provider_not_configured: 'The selected voice provider is not configured.',
  bad_voice: 'The selected voice is not available.',
  empty_text: 'There is no speakable text.',
  too_long: 'The text is too long.',
  auth: 'The speech provider rejected the credential.',
  quota: 'The speech provider quota is exhausted.',
  rate_limited: 'The speech provider is rate limiting requests.',
  empty_audio: 'The speech provider returned no audio.',
  synth_failed: 'Speech synthesis failed.',
  play_failed: 'Audio playback failed.',
  bad_request: 'The request is invalid.',
  not_found: 'The requested item was not found.',
  internal: 'Internal error.',
}

export class TtsError extends Error {
  /**
   * @param {string} code public error code
   * @param {object} [options]
   * @param {string} [options.message] internal message (never sent to client)
   * @param {number} [options.status] HTTP status override
   * @param {unknown} [options.cause]
   */
  constructor(code, options = {}) {
    super(options.message || MESSAGE[code] || code)
    this.name = 'TtsError'
    this.code = code in STATUS ? code : 'internal'
    this.status = options.status || STATUS[this.code] || 500
    if (options.cause !== undefined) this.cause = options.cause
  }
}

export function publicMessage(code) {
  return MESSAGE[code] || MESSAGE.internal
}

/** Convert any thrown value into a safe public error body. */
export function toPublicError(error) {
  if (error instanceof TtsError) {
    return { code: error.code, message: publicMessage(error.code) }
  }
  return { code: 'internal', message: publicMessage('internal') }
}
