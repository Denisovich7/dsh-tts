import { test } from 'node:test'
import assert from 'node:assert/strict'

import { DOUBAO_CREDENTIAL_KEY, createCredentialPort } from '../src/credentials.js'
import { TtsError } from '../src/errors.js'

test('clearKey without deleteRecord refuses instead of writing a blank key', async () => {
  let stored = { kind: 'api-key', key: 'sk-existing-abcdefgh' }
  const writes = []
  const port = createCredentialPort({
    async readRecord() {
      return stored
    },
    async modifyRecord(_key, mutate) {
      writes.push('modify')
      stored = mutate(stored)
    },
  })

  assert.equal(port.available, true)
  await assert.rejects(
    () => port.clearKey(),
    (error) =>
      error instanceof TtsError && error.code === 'provider_not_configured',
  )
  // The real key is untouched and no blank record was written.
  assert.equal(await port.readKey(), 'sk-existing-abcdefgh')
  assert.deepEqual(writes, [])
})

test('clearKey uses deleteRecord when the service exposes it', async () => {
  const records = new Map([[DOUBAO_CREDENTIAL_KEY, { kind: 'api-key', key: 'sk-x-12345678' }]])
  let deleted = null
  const port = createCredentialPort({
    async readRecord(key) {
      return records.get(key)
    },
    async modifyRecord(key, mutate) {
      records.set(key, mutate(records.get(key)))
    },
    async deleteRecord(key) {
      deleted = key
      records.delete(key)
    },
  })

  const result = await port.clearKey()
  assert.deepEqual(result, { configured: false })
  assert.equal(deleted, DOUBAO_CREDENTIAL_KEY)
  assert.equal(await port.readKey(), null)
})
