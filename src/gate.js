/**
 * Pure read-aloud gate. Order and reasons are contractual (MVP §5.1).
 */

/**
 * @param {object} input
 * @param {boolean} input.workspaceAllowed
 * @param {boolean} input.sessionEnabled
 * @param {boolean} input.consentGiven
 * @param {boolean} input.providerReady
 * @returns {{allow: boolean, reason?: string}}
 */
export function gate(input) {
  const state = input || {}
  if (!state.workspaceAllowed) return { allow: false, reason: 'workspace_not_enabled' }
  if (!state.sessionEnabled) return { allow: false, reason: 'session_off' }
  if (!state.consentGiven) return { allow: false, reason: 'consent_required' }
  if (!state.providerReady) return { allow: false, reason: 'provider_not_configured' }
  return { allow: true }
}

/** True when the reason means the session header must not render at all. */
export function isHiddenReason(reason) {
  return reason === 'workspace_not_enabled' || reason === 'ungrouped'
}
