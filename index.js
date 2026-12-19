/**
 * dsh-tts host half.
 *
 * Mounts /dsh-tts-api on ctx.webServer. All speech is synthesized on the host
 * (SAPI process or Doubao HTTP) and returned as base64 inside JSON — the
 * Electron IPC bridge carries no streaming responses.
 */

import { randomUUID } from 'node:crypto'
import {
  createSettingsStore,
  normalizeSettings,
  resolveDataDir,
} from './src/config.js'
import {
  createStateStore,
  isSessionEnabled,
  withSessionEnabled,
} from './src/state.js'
import {
  createCredentialPort,
  credentialsFromCtx,
  isValidKeyString,
} from './src/credentials.js'
import { gate } from './src/gate.js'
import { clean } from './src/clean.js'
import { segment } from './src/segment.js'
import {
  listWorkspaceChoices,
  resolveSessionWorkspace,
  sessionCwd,
} from './src/workspaces.js'
import { createLogger } from './src/logger.js'
import { TtsError, toPublicError } from './src/errors.js'
import { chooseVoice, createProviders, providerReadiness } from './src/providers/index.js'
import {
  buildTrustedHosts,
  isTrustedApiRequest,
  trustedHostsFromContext,
} from './src/http-guard.js'

export const name = 'dsh-tts'
export const inject = ['webServer', 'credentials']

export const API_PREFIX = '/dsh-tts-api'
export const MAX_TEXT_CHARS = 5000
// Preview never segments, so cap it to stay well under the Windows command
// line limit for the base64-embedded SAPI script.
export const MAX_PREVIEW_CHARS = 1000
export const MAX_BODY_BYTES = 128 * 1024
export const SPEECH_TTL_MS = 10 * 60 * 1000
export const MAX_SPEECH_ENTRIES = 20
// Late-mounted DSH services (credentials / workspaceRegistry / webStartup) are
// re-resolved at most this often, so a plugin that loads first still upgrades.
export const SERVICE_CACHE_MS = 5000

function writeJson(res, status, payload) {
  const body = JSON.stringify(payload)
  try {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.setHeader('content-length', Buffer.byteLength(body))
  } catch {
    // Some embedded responses allow only end(); keep going.
  }
  res.end(body)
}

function ok(res, data = {}) {
  writeJson(res, 200, { ok: true, ...data })
}

function fail(res, error) {
  const publicError = toPublicError(error)
  const status = error instanceof TtsError ? error.status : 500
  writeJson(res, status, { ok: false, error: publicError })
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      throw new TtsError('too_long', { message: 'request body too large', status: 413 })
    }
    chunks.push(buffer)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new TtsError('bad_request', { message: 'invalid json body' })
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TtsError('bad_request', { message: 'json body must be an object' })
  }
  return parsed
}

function textField(value, { max = MAX_TEXT_CHARS, code = 'bad_request' } = {}) {
  if (typeof value !== 'string') throw new TtsError(code, { message: 'text must be a string' })
  const trimmed = value.trim()
  if (trimmed.length > max) throw new TtsError('too_long', { message: `text over ${max} chars` })
  return trimmed
}

function sessionIdField(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) {
    throw new TtsError('bad_request', { message: 'invalid sessionId' })
  }
  return value.trim()
}

function normalizePathname(rawPath) {
  let pathname = String(rawPath || '/')
  try {
    pathname = new URL(pathname, 'http://dsh.local').pathname
  } catch {
    pathname = String(rawPath || '/').split('?')[0]
  }
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    // keep raw
  }
  if (pathname.startsWith(API_PREFIX)) pathname = pathname.slice(API_PREFIX.length)
  if (!pathname) pathname = '/'
  if (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1)
  return pathname
}

function registryFromCtx(ctx) {
  if (!ctx) return null
  try {
    if (ctx.workspaceRegistry) return ctx.workspaceRegistry
    if (typeof ctx.get === 'function') return ctx.get('workspaceRegistry') || null
  } catch {
    return null
  }
  return null
}

/**
 * Register `invalidate` on the launcher-provided readiness signal.
 *
 * DSH emits no `ready` event on the cordis context; the launcher instead
 * provides `ctx.appReady` with `onReady(listener) -> disposer` (the listener
 * runs immediately when startup already committed). The service may be absent
 * in embedded hosts and in tests, in which case this is a silent no-op.
 */
function registerAppReadyInvalidation(ctx, invalidate) {
  if (!ctx) return
  let appReady
  try {
    appReady = typeof ctx.get === 'function' ? ctx.get('appReady') : ctx.appReady
  } catch {
    return
  }
  if (!appReady || typeof appReady.onReady !== 'function') return

  let cancel = null
  let started = false
  const start = () => {
    if (started) return
    started = true
    try {
      cancel = appReady.onReady(invalidate)
    } catch {
      cancel = null
    }
  }
  const dispose = () => {
    if (cancel === null || cancel === undefined) return
    const handle = cancel
    cancel = null
    try {
      if (typeof handle === 'function') handle()
      else if (handle && typeof handle.dispose === 'function') handle.dispose()
    } catch {
      // The readiness subscription is already gone; never fail disposal.
    }
  }

  if (typeof ctx.effect === 'function') {
    try {
      ctx.effect(
        () => {
          start()
          return dispose
        },
        'dsh-tts: application readiness',
      )
      return
    } catch {
      // A minimal fake context may reject effects; still subscribe directly.
    }
  }
  start()
}

/**
 * Build the host app. Exported so tests can inject fake services.
 *
 * @param {object} ctx cordis context (may be a fake in tests)
 * @param {object} [options]
 * @param {string} [options.dataDir]
 * @param {string} [options.dshHome]
 * @param {object|null} [options.credentials] credential service override
 * @param {object} [options.credentialsPort]
 * @param {object|null} [options.workspaceRegistry]
 * @param {Function|null} [options.sessionCwd]
 * @param {Function} [options.fetchImpl]
 * @param {Function} [options.sapiRunner]
 * @param {object} [options.logger]
 * @param {string[]} [options.trustedHosts] non-loopback Host authorities to trust
 * @param {boolean} [options.exposeTestHooks] expose _speeches/_bootstrap/... (tests only)
 */
export function createApp(ctx, options = {}) {
  const dataDir = resolveDataDir({ dataDir: options.dataDir, dshHome: options.dshHome })
  const settingsStore = createSettingsStore(dataDir)
  const stateStore = createStateStore(dataDir)
  const logger = options.logger || createLogger(ctx && ctx.logger)

  const has = (key) => Object.prototype.hasOwnProperty.call(options, key)
  const hasPortInjection = has('credentialsPort')
  const hasCredentialInjection = has('credentials')
  const hasRegistryInjection = has('workspaceRegistry')
  const hasCwdInjection = has('sessionCwd')

  // Services may mount after this plugin (cordis readiness order is not
  // guaranteed). Resolve lazily with a short cache instead of freezing the
  // first—possibly empty—view for the lifetime of the app. Explicit test
  // injections stay static.
  let serviceCache = null
  let serviceCacheAt = 0
  function resolveServices() {
    const now = Date.now()
    if (serviceCache && now - serviceCacheAt < SERVICE_CACHE_MS) return serviceCache
    let port
    if (hasPortInjection) port = options.credentialsPort
    else if (hasCredentialInjection) port = createCredentialPort(options.credentials)
    else port = createCredentialPort(credentialsFromCtx(ctx))
    const registry = hasRegistryInjection ? options.workspaceRegistry : registryFromCtx(ctx)
    const cwdReader = hasCwdInjection
      ? options.sessionCwd
      : (sessionId) => sessionCwd(ctx, sessionId)
    serviceCache = { credentialPort: port, registry, cwdReader }
    serviceCacheAt = now
    return serviceCache
  }
  function getCredentialPort() {
    const { credentialPort } = resolveServices()
    return credentialPort || null
  }

  // Providers are constructed once; this stable facade re-resolves the real
  // credential port through the service cache on every call.
  const providerCredentialPort = {
    get available() {
      const port = getCredentialPort()
      return Boolean(port && port.available)
    },
    status() {
      const port = getCredentialPort()
      return port
        ? port.status()
        : Promise.resolve({ available: false, configured: false, reason: 'unsupported' })
    },
    readKey() {
      const port = getCredentialPort()
      return port ? port.readKey() : Promise.resolve(null)
    },
    setKey(key) {
      const port = getCredentialPort()
      if (!port) {
        throw new TtsError('provider_not_configured', {
          message: 'credential storage is not available in this profile',
        })
      }
      return port.setKey(key)
    },
    clearKey() {
      const port = getCredentialPort()
      return port ? port.clearKey() : Promise.resolve({ configured: false })
    },
  }

  const providers = createProviders({
    credentialPort: providerCredentialPort,
    fetchImpl: options.fetchImpl,
    logger,
    sapiRunner: options.sapiRunner,
  })

  let trustedHostsCache = null
  let trustedHostsCacheAt = 0
  function getTrustedHosts() {
    const now = Date.now()
    if (trustedHostsCache && now - trustedHostsCacheAt < SERVICE_CACHE_MS) {
      return trustedHostsCache
    }
    const entries = has('trustedHosts') ? options.trustedHosts : trustedHostsFromContext(ctx)
    trustedHostsCache = buildTrustedHosts(entries, (message) => {
      logger.warn('TTS_TRUSTED_HOST_IGNORED', { reason: message })
    })
    trustedHostsCacheAt = now
    return trustedHostsCache
  }

  function invalidateServices() {
    serviceCache = null
    serviceCacheAt = 0
    trustedHostsCache = null
    trustedHostsCacheAt = 0
  }
  // Cordis/DSH does not emit a `ready` event; readiness comes from appReady.
  registerAppReadyInvalidation(ctx, invalidateServices)

  /** @type {Map<string, object>} */
  const speeches = new Map()
  let lastError = null

  function noteError(error) {
    if (!(error instanceof TtsError)) return
    lastError = { code: error.code, at: new Date().toISOString() }
  }

  function pruneSpeeches(now = Date.now()) {
    for (const [id, entry] of [...speeches]) {
      if (entry.expiresAt <= now) speeches.delete(id)
    }
    if (speeches.size <= MAX_SPEECH_ENTRIES) return
    const ordered = [...speeches.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)
    for (const [id] of ordered.slice(0, speeches.size - MAX_SPEECH_ENTRIES)) {
      const entry = speeches.get(id)
      for (const controller of entry?.controllers || []) {
        try {
          controller.abort()
        } catch {
          // ignore
        }
      }
      speeches.delete(id)
    }
  }

  async function readSettings() {
    return settingsStore.read()
  }

  async function sessionContext(sessionId) {
    const [settings, state] = await Promise.all([settingsStore.read(), stateStore.read()])
    const { registry, cwdReader } = resolveServices()
    let cwd = null
    if (sessionId) {
      try {
        cwd = typeof cwdReader === 'function' ? cwdReader(sessionId) : null
      } catch {
        cwd = null
      }
    }
    const workspace = await resolveSessionWorkspace({
      sessionId,
      cwd,
      registry,
      allowedWorkspaces: settings.allowedWorkspaces,
    })
    const provider = providers.get(settings.provider)
    const readiness = await providerReadiness(provider)
    const consentGiven = Boolean(settings.consentAt)
    const sessionEnabled = isSessionEnabled(state, sessionId)
    return {
      settings,
      state,
      workspace,
      providerId: settings.provider,
      readiness,
      consentGiven,
      sessionEnabled,
      gate: gate({
        workspaceAllowed: workspace.allowed,
        sessionEnabled,
        consentGiven,
        providerReady: readiness.ready,
      }),
    }
  }

  async function effectiveVoice(settings, providerId = settings.provider) {
    const provider = providers.get(providerId)
    if (!provider) return ''
    if (providerId === 'doubao' && settings.provider === 'doubao' && settings.voice) {
      return settings.voice
    }
    try {
      return await chooseVoice(provider, providerId, settings.voice, settings.voice)
    } catch {
      try {
        const voices = await provider.listVoices()
        return voices[0]?.id || ''
      } catch {
        return ''
      }
    }
  }

  async function settingsView(settings) {
    const port = getCredentialPort()
    const [credentialStatus, readiness, voices] = await Promise.all([
      port ? port.status() : Promise.resolve({ available: false, configured: false }),
      providerReadiness(providers.get(settings.provider)),
      (async () => {
        try {
          const provider = providers.get(settings.provider)
          return provider ? await provider.listVoices() : []
        } catch {
          return []
        }
      })(),
    ])
    const voice = await effectiveVoice(settings)
    return {
      provider: settings.provider,
      voice,
      rate: settings.rate,
      voices,
      allowedWorkspaces: settings.allowedWorkspaces,
      consentAt: settings.consentAt,
      configured: Boolean(credentialStatus.configured),
      credentialsAvailable: Boolean(credentialStatus.available),
      providerReady: readiness.ready,
      providerReason: readiness.reason,
    }
  }

  async function bootstrap(sessionId) {
    const context = await sessionContext(sessionId)
    const voice = await effectiveVoice(context.settings)
    return {
      workspace: context.workspace,
      session: { enabled: context.sessionEnabled },
      consentRequired: !context.consentGiven,
      provider: {
        id: context.providerId,
        ready: context.readiness.ready,
        ...(context.readiness.reason ? { reason: context.readiness.reason } : {}),
      },
      voice,
    }
  }

  // ── route handlers ───────────────────────────────────────────────────────

  async function handleBootstrap(req, res, url) {
    const sessionId = typeof url.searchParams.get('sessionId') === 'string'
      ? url.searchParams.get('sessionId')
      : ''
    if (!sessionId) throw new TtsError('bad_request', { message: 'sessionId required' })
    ok(res, await bootstrap(sessionIdField(sessionId)))
  }

  async function handleGetSettings(req, res) {
    const settings = await readSettings()
    const view = await settingsView(settings)
    ok(res, { settings: view, ...view })
  }

  async function handlePutSettings(req, res) {
    const body = await readJsonBody(req)
    const current = await readSettings()
    let provider = current.provider
    if (Object.prototype.hasOwnProperty.call(body, 'provider')) {
      if (!providers.has(body.provider)) {
        throw new TtsError('bad_request', { message: 'unknown provider' })
      }
      provider = body.provider
    }
    let voice = current.voice
    if (Object.prototype.hasOwnProperty.call(body, 'voice')) {
      if (typeof body.voice !== 'string') {
        throw new TtsError('bad_request', { message: 'voice must be a string' })
      }
      voice = body.voice.trim().slice(0, 256)
    } else if (provider !== current.provider) {
      voice = ''
    }

    let allowedWorkspaces = current.allowedWorkspaces
    if (Object.prototype.hasOwnProperty.call(body, 'allowedWorkspaces')) {
      if (!Array.isArray(body.allowedWorkspaces) || body.allowedWorkspaces.length > 200) {
        throw new TtsError('bad_request', { message: 'allowedWorkspaces must be an array' })
      }
      for (const entry of body.allowedWorkspaces) {
        if (typeof entry !== 'string' || entry.length > 1000) {
          throw new TtsError('bad_request', { message: 'invalid workspace path' })
        }
      }
      allowedWorkspaces = body.allowedWorkspaces
    }

    let rate = current.rate
    if (Object.prototype.hasOwnProperty.call(body, 'rate')) {
      const n = Number(body.rate)
      if (!Number.isFinite(n)) throw new TtsError('bad_request', { message: 'invalid rate' })
      rate = Math.min(10, Math.max(-10, Math.round(n)))
    }

    if (provider === 'sapi' && voice) {
      try {
        const voices = await providers.get('sapi').listVoices()
        if (voices.length > 0 && !voices.some((item) => item.id === voice)) {
          throw new TtsError('bad_voice', { message: 'system voice not installed' })
        }
      } catch (error) {
        if (error instanceof TtsError) throw error
        // Enumeration failure: save anyway, readiness already reports it.
      }
    }

    const next = normalizeSettings({
      ...current,
      provider,
      voice,
      rate,
      allowedWorkspaces,
    })
    const saved = await settingsStore.update(() => next)
    ok(res, { settings: await settingsView(saved) })
  }

  async function handleKey(req, res) {
    const body = await readJsonBody(req)
    if (body.action !== 'set' && body.action !== 'clear') {
      throw new TtsError('bad_request', { message: 'action must be set or clear' })
    }
    const port = getCredentialPort()
    if (!port || !port.available) {
      if (body.action === 'clear') {
        ok(res, { configured: false, credentialsAvailable: false })
        return
      }
      throw new TtsError('provider_not_configured', {
        message: 'credential storage unavailable',
      })
    }
    if (body.action === 'set') {
      if (!isValidKeyString(body.key)) {
        throw new TtsError('bad_request', { message: 'invalid api key' })
      }
      await port.setKey(body.key)
      ok(res, { configured: true, credentialsAvailable: true })
      return
    }
    await port.clearKey()
    ok(res, { configured: false, credentialsAvailable: true })
  }

  async function handleWorkspaces(req, res) {
    const settings = await readSettings()
    const { registry } = resolveServices()
    const choices = await listWorkspaceChoices(registry, settings.allowedWorkspaces)
    ok(res, choices)
  }

  async function handleVoices(req, res, url) {
    const settings = await readSettings()
    const providerId = url.searchParams.get('provider') || settings.provider
    const provider = providers.get(providerId)
    if (!provider) throw new TtsError('bad_request', { message: 'unknown provider' })
    try {
      const items = await provider.listVoices()
      ok(res, { items })
    } catch {
      ok(res, { items: [], reason: 'unavailable' })
    }
  }

  async function handlePreview(req, res) {
    const body = await readJsonBody(req)
    const settings = await readSettings()
    const providerId = typeof body.provider === 'string' && body.provider ? body.provider : settings.provider
    const provider = providers.get(providerId)
    if (!provider) throw new TtsError('bad_request', { message: 'unknown provider' })
    const raw = textField(body.text, { max: MAX_PREVIEW_CHARS })
    const cleaned = clean(raw)
    if (!cleaned) throw new TtsError('empty_text')
    const requested = typeof body.voice === 'string' ? body.voice : ''
    const fallback = providerId === settings.provider ? settings.voice : ''
    const voice = await chooseVoice(provider, providerId, requested, fallback)
    const readiness = await providerReadiness(provider)
    if (!readiness.ready) {
      throw new TtsError('provider_not_configured', {
        message: `provider not ready: ${readiness.reason || 'unknown'}`,
      })
    }
    const result = await provider.synthesize({
      text: cleaned.slice(0, MAX_TEXT_CHARS),
      voice,
      rate: settings.rate,
    })
    ok(res, {
      audioBase64: result.audioBase64,
      mime: result.mime,
      durationMs: result.durationMs,
    })
  }

  async function handleConsent(req, res) {
    const now = new Date().toISOString()
    const saved = await settingsStore.update((current) => ({
      ...current,
      consentAt: current.consentAt || now,
    }))
    ok(res, { consentAt: saved.consentAt })
  }

  async function handleSessionToggle(req, res) {
    const body = await readJsonBody(req)
    const sessionId = sessionIdField(body.sessionId)
    if (typeof body.enabled !== 'boolean') {
      throw new TtsError('bad_request', { message: 'enabled must be boolean' })
    }
    if (body.enabled) {
      const context = await sessionContext(sessionId)
      if (!context.consentGiven) throw new TtsError('consent_required')
      if (!context.workspace.allowed) throw new TtsError('workspace_not_enabled')
      if (!context.readiness.ready) {
        throw new TtsError('provider_not_configured', {
          message: `provider not ready: ${context.readiness.reason || 'unknown'}`,
        })
      }
    }
    const saved = await stateStore.update((state) =>
      withSessionEnabled(state, sessionId, body.enabled),
    )
    ok(res, { enabled: isSessionEnabled(saved, sessionId) })
  }

  async function handlePrepare(req, res) {
    const body = await readJsonBody(req)
    const sessionId = sessionIdField(body.sessionId)
    const messageId = typeof body.messageId === 'string' ? body.messageId.slice(0, 256) : ''
    const raw = textField(body.text)
    const context = await sessionContext(sessionId)
    if (!context.gate.allow) {
      throw new TtsError(context.gate.reason || 'internal')
    }
    const cleaned = clean(raw)
    if (!cleaned) throw new TtsError('empty_text')
    const { segments } = segment(cleaned, 300)
    if (segments.length === 0) throw new TtsError('empty_text')
    const voice = await effectiveVoice(context.settings)
    if (!voice) {
      throw new TtsError('provider_not_configured', { message: 'no voice selected' })
    }
    pruneSpeeches()
    const speechId = randomUUID()
    const now = Date.now()
    speeches.set(speechId, {
      id: speechId,
      sessionId,
      messageId,
      providerId: context.settings.provider,
      voice,
      rate: context.settings.rate,
      segments,
      totalChars: cleaned.length,
      createdAt: now,
      expiresAt: now + SPEECH_TTL_MS,
      controllers: new Set(),
    })
    logger.info('TTS_SPEECH_PREPARED', {
      segments: segments.length,
      chars: cleaned.length,
      provider: context.settings.provider,
    })
    ok(res, {
      speechId,
      segments: segments.map((text, index) => ({ index, chars: text.length })),
      totalChars: cleaned.length,
    })
  }

  async function handleSpeak(req, res) {
    const body = await readJsonBody(req)
    const speechId = typeof body.speechId === 'string' ? body.speechId : ''
    const index = Number(body.index)
    const entry = speeches.get(speechId)
    if (!entry || entry.expiresAt <= Date.now()) {
      if (entry) speeches.delete(speechId)
      throw new TtsError('not_found', { message: 'unknown speech' })
    }
    if (!Number.isInteger(index) || index < 0 || index >= entry.segments.length) {
      throw new TtsError('bad_request', { message: 'segment index out of range' })
    }
    const context = await sessionContext(entry.sessionId)
    if (!context.gate.allow) {
      throw new TtsError(context.gate.reason || 'internal')
    }
    const provider = providers.get(entry.providerId)
    if (!provider) throw new TtsError('provider_not_configured', { message: 'provider removed' })

    const controller = new AbortController()
    entry.controllers.add(controller)
    const onClose = () => {
      if (!res.writableEnded) controller.abort()
    }
    try {
      res.on('close', onClose)
    } catch {
      // fake responses in tests may not be emitters
    }
    try {
      const result = await provider.synthesize({
        text: entry.segments[index],
        voice: entry.voice,
        rate: entry.rate,
        signal: controller.signal,
      })
      ok(res, {
        audioBase64: result.audioBase64,
        mime: result.mime,
        durationMs: result.durationMs,
      })
    } finally {
      entry.controllers.delete(controller)
      try {
        res.off('close', onClose)
      } catch {
        // ignore
      }
    }
  }

  async function handleAbort(req, res) {
    const body = await readJsonBody(req)
    const speechId = typeof body.speechId === 'string' ? body.speechId : ''
    const entry = speeches.get(speechId)
    if (entry) {
      for (const controller of entry.controllers) {
        try {
          controller.abort()
        } catch {
          // ignore
        }
      }
      speeches.delete(speechId)
    }
    ok(res, {})
  }

  async function handleDiagnose(req, res) {
    const settings = await readSettings()
    const [sapi, doubao, readiness] = await Promise.all([
      providers.get('sapi').diagnose(),
      providers.get('doubao').diagnose(),
      providerReadiness(providers.get(settings.provider)),
    ])
    ok(res, {
      provider: settings.provider,
      voice: await effectiveVoice(settings),
      providerReady: readiness.ready,
      providerReason: readiness.reason,
      sapi,
      doubao,
      lastError,
    })
  }

  // ── dispatch ─────────────────────────────────────────────────────────────

  const routes = new Map([
    ['GET /bootstrap', handleBootstrap],
    ['GET /settings', handleGetSettings],
    ['PUT /settings', handlePutSettings],
    ['POST /key', handleKey],
    ['GET /workspaces', handleWorkspaces],
    ['GET /voices', handleVoices],
    ['POST /preview', handlePreview],
    ['POST /consent', handleConsent],
    ['POST /session-toggle', handleSessionToggle],
    ['POST /prepare', handlePrepare],
    ['POST /speak', handleSpeak],
    ['POST /abort', handleAbort],
    ['POST /diagnose', handleDiagnose],
  ])

  async function handler(req, res) {
    const started = Date.now()
    let routeKey = 'unmatched'
    try {
      // Trust fence runs before the body is read: a cross-site page must not
      // be able to rewrite the key/settings or trigger billable synthesis.
      if (!isTrustedApiRequest(req, getTrustedHosts())) {
        logger.warn('TTS_API_FORBIDDEN', { ms: Date.now() - started })
        writeJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'forbidden' } })
        return
      }
      const url = new URL(req.url || '/', 'http://dsh.local')
      const pathname = normalizePathname(req.url)
      const method = String(req.method || 'GET').toUpperCase()
      // This API has no CORS intent: it is same-origin only and mutating routes
      // are JSON POST/PUT. Answer preflight explicitly (405) instead of a
      // misleading 404; nothing is granted.
      if (method === 'OPTIONS') {
        try {
          res.setHeader('allow', 'GET, POST, PUT')
        } catch {
          // embedded responses may not accept headers
        }
        writeJson(res, 405, {
          ok: false,
          error: { code: 'method_not_allowed', message: 'method not allowed' },
        })
        return
      }
      routeKey = `${method} ${pathname}`
      const route = routes.get(routeKey)
      if (!route) throw new TtsError('not_found', { message: 'unknown route' })
      // Every mutating route is JSON-only. This also closes the text/plain
      // "simple request" CORS-preflight bypass. GET reads stay unrestricted.
      if (method === 'POST' || method === 'PUT') {
        const headers = req.headers || {}
        const contentType =
          typeof headers['content-type'] === 'string'
            ? headers['content-type'].toLowerCase().split(';')[0].trim()
            : ''
        if (contentType !== 'application/json') {
          throw new TtsError('unsupported_media_type')
        }
      }
      await route(req, res, url)
    } catch (error) {
      noteError(error)
      const code = error instanceof TtsError ? error.code : 'internal'
      const level = code === 'internal' ? 'error' : 'warn'
      logger[level]('TTS_API_FAILED', { route: routeKey, code, ms: Date.now() - started })
      if (!res.writableEnded) fail(res, error)
    }
  }

  const app = {
    handler,
    dataDir,
    settingsStore,
    stateStore,
    credentialPort: providerCredentialPort,
    providers,
  }
  // Debug internals are only exposed when a test explicitly asks for them.
  if (options.exposeTestHooks === true) {
    Object.assign(app, {
      _speeches: speeches,
      _bootstrap: bootstrap,
      _sessionContext: sessionContext,
      _lastError: () => lastError,
    })
  }
  return app
}

/** Cordis host entry. */
export function apply(ctx) {
  const app = createApp(ctx)
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: API_PREFIX,
        handler: app.handler,
      }),
    'dsh-tts: API routes',
  )
  return app
}
