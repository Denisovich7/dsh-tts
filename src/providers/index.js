/**
 * Provider registry. Both providers expose:
 *   id, isReady(), listVoices(), synthesize({text, voice, rate, signal}), diagnose()
 */

import { createSapiProvider } from './sapi.js'
import { createDoubaoProvider } from './doubao.js'
import { TtsError } from '../errors.js'

export const PROVIDER_IDS = ['sapi', 'doubao']

/**
 * @param {object} options
 * @param {import('../credentials.js').createCredentialPort} [options.credentialPort]
 * @param {Function} [options.fetchImpl]
 * @param {ReturnType<import('../logger.js').createLogger>} [options.logger]
 * @param {Function} [options.sapiRunner]
 */
export function createProviders(options = {}) {
  const { credentialPort, fetchImpl, logger, sapiRunner } = options
  const sapi = createSapiProvider({ runner: sapiRunner, logger })
  const doubao = createDoubaoProvider({
    readKey: credentialPort ? () => credentialPort.readKey() : undefined,
    keyStatus: credentialPort ? () => credentialPort.status() : undefined,
    fetchImpl,
    logger,
  })
  const map = { sapi, doubao }
  return {
    get(id) {
      return PROVIDER_IDS.includes(id) ? map[id] : null
    },
    has(id) {
      return PROVIDER_IDS.includes(id)
    },
  }
}

/**
 * Pick the effective voice for a provider.
 * SAPI voices must be installed; Doubao accepts a custom voice_type.
 */
export async function chooseVoice(provider, providerId, requested, fallback) {
  if (!provider) throw new TtsError('provider_not_configured', { message: 'unknown provider' })
  const wanted = typeof requested === 'string' ? requested.trim().slice(0, 256) : ''
  if (providerId === 'doubao' && wanted) return wanted
  let voices = []
  try {
    voices = await provider.listVoices()
  } catch (error) {
    if (error instanceof TtsError) throw error
    throw new TtsError('provider_not_configured', { message: 'cannot list voices', cause: error })
  }
  if (voices.length === 0) {
    throw new TtsError('provider_not_configured', { message: 'provider has no voices' })
  }
  if (wanted) {
    if (voices.some((voice) => voice.id === wanted)) return wanted
    throw new TtsError('bad_voice', { message: 'voice not in provider list' })
  }
  if (fallback && voices.some((voice) => voice.id === fallback)) return fallback
  return voices[0].id
}

/** Never throws: bootstrap and gate need a boolean plus a reason. */
export async function providerReadiness(provider) {
  if (!provider) return { ready: false, reason: 'unknown_provider' }
  try {
    const result = await provider.isReady()
    return { ready: Boolean(result && result.ready), ...(result && result.reason ? { reason: result.reason } : {}) }
  } catch {
    return { ready: false, reason: 'unavailable' }
  }
}
