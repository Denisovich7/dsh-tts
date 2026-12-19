import { test } from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createApp } from '../index.js'

/**
 * A minimal cordis-like context: `get` resolves services, `effect` runs the
 * callback once and records its disposer. `on` must never be used — DSH has
 * no `ready` event; readiness comes from ctx.get('appReady').onReady().
 */
function fakeContext({ appReady, credentialService }) {
  const disposers = []
  const ctx = {
    get(name) {
      if (name === 'appReady') return appReady
      if (name === 'credentials') return credentialService
      if (name === 'webStartup') return { trustedHosts: [] }
      if (name === 'webServer') return null
      return null
    },
    effect(callback) {
      const dispose = callback()
      disposers.push(dispose)
      return dispose
    },
    on() {
      throw new Error('ctx.on must not be used: DSH emits no ready event')
    },
  }
  return { ctx, disposers }
}

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tts-lazy-'))
  try {
    await fn(dir)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

test('late-mounted credentials are picked up via appReady.onReady (and unsubscribed)', async () => {
  await withTempDir(async (dir) => {
    let credentialService = null
    let readyListener = null
    let cancelCalls = 0
    const appReady = {
      onReady(callback) {
        readyListener = callback
        return () => {
          cancelCalls += 1
          readyListener = null
        }
      },
    }
    const { ctx, disposers } = fakeContext({ appReady, credentialService: null })
    // Keep the dynamic credential lookup working with the plain fakeContext.
    const originalGet = ctx.get
    ctx.get = (name) =>
      name === 'credentials' ? credentialService : originalGet.call(ctx, name)

    const app = createApp(ctx, { dataDir: dir })
    assert.equal(app.credentialPort.available, false)
    assert.equal(typeof readyListener, 'function')
    assert.equal(disposers.length, 1)

    credentialService = {
      async readRecord() {
        return { kind: 'api-key', key: 'sk-late-mount-abcdefgh' }
      },
      async modifyRecord() {},
      async deleteRecord() {},
    }
    // Still inside the short cache: the app does not thrash services per call.
    assert.equal(app.credentialPort.available, false)

    readyListener()
    assert.equal(app.credentialPort.available, true)
    assert.equal((await app.credentialPort.status()).configured, true)
    assert.equal(await app.credentialPort.readKey(), 'sk-late-mount-abcdefgh')

    // Disposing the effect unsubscribes from the readiness signal.
    disposers[0]()
    assert.equal(cancelCalls, 1)
    assert.equal(readyListener, null)
    // Idempotent: a second dispose must not call the cancel handle again.
    disposers[0]()
    assert.equal(cancelCalls, 1)
  })
})

test('appReady may return an object with dispose(); missing appReady is silent', async () => {
  await withTempDir(async (dir) => {
    let disposeCalls = 0
    const appReady = {
      onReady() {
        return {
          dispose() {
            disposeCalls += 1
          },
        }
      },
    }
    const { ctx, disposers } = fakeContext({ appReady, credentialService: null })
    createApp(ctx, { dataDir: dir })
    assert.equal(disposers.length, 1)
    disposers[0]()
    assert.equal(disposeCalls, 1)
  })

  await withTempDir(async (dir) => {
    // No appReady service: activation must still succeed, with no subscription.
    const ctx = {
      get() {
        return undefined
      },
    }
    const app = createApp(ctx, { dataDir: dir })
    assert.ok(app.handler)
  })
})
