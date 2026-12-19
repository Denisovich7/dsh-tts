import { test } from 'node:test'
import assert from 'node:assert/strict'

import { gate, isHiddenReason } from '../src/gate.js'

const ALLOW = {
  workspaceAllowed: true,
  sessionEnabled: true,
  consentGiven: true,
  providerReady: true,
}

test('allows only when every condition is true', () => {
  assert.deepEqual(gate(ALLOW), { allow: true })
})

test('checks conditions in contractual order', () => {
  assert.deepEqual(
    gate({
      workspaceAllowed: false,
      sessionEnabled: false,
      consentGiven: false,
      providerReady: false,
    }),
    { allow: false, reason: 'workspace_not_enabled' },
  )
  assert.deepEqual(
    gate({ ...ALLOW, workspaceAllowed: false, sessionEnabled: false, consentGiven: false }),
    { allow: false, reason: 'workspace_not_enabled' },
  )
  assert.deepEqual(
    gate({ ...ALLOW, sessionEnabled: false, consentGiven: false, providerReady: false }),
    { allow: false, reason: 'session_off' },
  )
  assert.deepEqual(
    gate({ ...ALLOW, consentGiven: false, providerReady: false }),
    { allow: false, reason: 'consent_required' },
  )
  assert.deepEqual(
    gate({ ...ALLOW, providerReady: false }),
    { allow: false, reason: 'provider_not_configured' },
  )
})

test('missing input is treated as closed', () => {
  assert.deepEqual(gate(), { allow: false, reason: 'workspace_not_enabled' })
  assert.deepEqual(gate(null), { allow: false, reason: 'workspace_not_enabled' })
  assert.deepEqual(gate({}), { allow: false, reason: 'workspace_not_enabled' })
})

test('only workspace reasons hide the header control', () => {
  assert.equal(isHiddenReason('workspace_not_enabled'), true)
  assert.equal(isHiddenReason('ungrouped'), true)
  assert.equal(isHiddenReason('session_off'), false)
  assert.equal(isHiddenReason('consent_required'), false)
  assert.equal(isHiddenReason('provider_not_configured'), false)
  assert.equal(isHiddenReason(undefined), false)
})
