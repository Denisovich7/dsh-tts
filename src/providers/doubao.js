/**
 * Doubao Seed TTS 2.0 provider (HTTP unidirectional stream / SSE).
 *
 * Request/response shape follows the exact MVP contract. The response is an
 * SSE stream that we consume on the host; the renderer only ever receives a
 * complete base64 audio payload in JSON.
 */

import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import https from 'node:https'
import { Readable } from 'node:stream'
import { TtsError } from '../errors.js'
import { estimateMs } from '../segment.js'

const WORKER_PATH = fileURLToPath(new URL('./doubao-worker.mjs', import.meta.url))

export const DOUBAO_BASE_URL = 'https://openspeech.bytedance.com'
export const DOUBAO_RESOURCE_ID = 'seed-tts-2.0'
export const DOUBAO_ENDPOINT = '/api/v3/tts/unidirectional/sse'

export const DOUBAO_TIMEOUT_MS = 15_000

export const DOUBAO_VOICES = Object.freeze([
  {
    id: 'ICL_uranus_zh_female_ruanmengtuanzi_tob',
    name: '团子',
    locale: 'zh-CN',
    gender: 'female',
  },
  {
    id: 'zh_female_qingchezizi_uranus_bigtts',
    name: '清澈梓梓',
    locale: 'zh-CN',
    gender: 'female',
  },
  {
    id: 'zh_male_lanyinmianbao_uranus_bigtts',
    name: '懒音绵宝',
    locale: 'zh-CN',
    gender: 'male',
  },
])

function mapHttpStatus(status) {
  if (status === 401 || status === 403) return 'auth'
  if (status === 402) return 'quota'
  if (status === 429) return 'rate_limited'
  return 'synth_failed'
}

function mapBusinessError(code, message) {
  const text = String(message || '')
  if (code === 3003 || /quota|balance|arrear|insufficient|余额|额度|欠费/i.test(text)) return 'quota'
  if (/rate|limit|qps|concurrent|too many|限流|并发/i.test(text)) return 'rate_limited'
  if (/auth|unauthor|forbidden|token|invalid .*key|鉴权|签名|密钥/i.test(text)) return 'auth'
  return 'synth_failed'
}

/**
 * Consume an SSE body, collecting base64 audio chunks.
 * @param {ReadableStream<Uint8Array>} body
 * @param {(chunk: Buffer) => void} onAudio
 * @param {AbortSignal} [signal]
 */
export async function consumeSse(body, onAudio, signal) {
  if (!body || typeof body.getReader !== 'function') {
    throw new TtsError('synth_failed', { message: 'response has no body' })
  }
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let carry = ''
  let eventData = []
  let lastCode = 0
  let audioChunks = 0

  const cancel = () => {
    try {
      const pending = reader.cancel()
      if (pending && typeof pending.catch === 'function') void pending.catch(() => {})
    } catch {
      // ignore
    }
  }
  const onAbort = () => cancel()
  if (signal) {
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', onAbort, { once: true })
  }

  const flushEvent = () => {
    if (eventData.length === 0) return
    const payload = eventData.join('\n').trim()
    eventData = []
    if (!payload || payload === '[DONE]') return
    let obj
    try {
      obj = JSON.parse(payload)
    } catch {
      return
    }
    const code = obj.code ?? obj.status_code ?? 0
    if (code !== 0 && code !== 20000000) {
      lastCode = Number(code) || -1
      const message = String(obj.message ?? obj.msg ?? '')
      throw new TtsError(mapBusinessError(lastCode, message), {
        message: `doubao api code ${lastCode}: ${message.slice(0, 160)}`,
      })
    }
    if (typeof obj.data === 'string' && obj.data.length > 0) {
      onAudio(Buffer.from(obj.data, 'base64'))
      audioChunks += 1
    }
  }

  const onLine = (line) => {
    if (line === '') {
      flushEvent()
      return
    }
    if (line.startsWith('data:')) eventData.push(line.slice(5).replace(/^ /, ''))
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      carry += decoder.decode(value, { stream: true })
      let index
      while ((index = carry.indexOf('\n')) >= 0) {
        const line = carry.slice(0, index).replace(/\r$/, '')
        carry = carry.slice(index + 1)
        onLine(line)
      }
    }
    carry += decoder.decode()
    if (carry) onLine(carry.replace(/\r$/, ''))
    flushEvent()
    if (signal && signal.aborted) throw new TtsError('synth_failed', { message: 'aborted' })
    return { code: lastCode, audioChunks }
  } catch (error) {
    cancel()
    throw error
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort)
    try {
      reader.releaseLock()
    } catch {
      // ignore
    }
  }
}

function combineSignals(timeoutSignal, callerSignal) {
  if (!callerSignal) return timeoutSignal
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([timeoutSignal, callerSignal])
  const controller = new AbortController()
  const forward = () => controller.abort()
  if (timeoutSignal.aborted || callerSignal.aborted) controller.abort()
  else {
    timeoutSignal.addEventListener('abort', forward, { once: true })
    callerSignal.addEventListener('abort', forward, { once: true })
  }
  return controller.signal
}

function base64Mime(contentType) {
  const type = String(contentType || '').toLowerCase()
  if (type.includes('wav')) return 'audio/wav'
  if (type.includes('ogg')) return 'audio/ogg'
  if (type.includes('pcm')) return 'audio/pcm'
  return 'audio/mpeg'
}

/**
 * One-shot synthesis.
 * @param {object} input
 * @param {string} input.apiKey
 * @param {string} input.text
 * @param {string} input.voice speaker / voice_type
 * @param {Function} [input.fetchImpl]
 * @param {AbortSignal} [input.signal]
 * @param {number} [input.timeoutMs]
 * @param {string} [input.baseUrl]
 */
/**
 * Minimal fetch-compatible POST over node:https. The DSH host's global fetch
 * can go through a carrier that makes the Doubao SSE endpoint answer 45002001
 * ("No readable text") even though the same bytes succeed from plain Node.
 * node:https is the same transport that direct Node uses, so it is the
 * reliable path for this endpoint; callers may still inject fetchImpl in tests.
 */
export async function httpsFetch(url, init = {}) {
  const target = new URL(url)
  const body = init.body
  const headers = { ...(init.headers || {}) }
  if (body !== undefined) headers['content-length'] = Buffer.byteLength(String(body))
  const res = await new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: target.hostname,
        port: target.port || 443,
        path: target.pathname + target.search,
        method: init.method || 'GET',
        headers,
      },
      resolve,
    )
    const timer = setTimeout(() => req.destroy(new Error('https request timed out')), 30000)
    const signal = init.signal
    const onAbort = () => req.destroy(new Error('https request aborted'))
    const cleanup = () => {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }
    if (signal) {
      if (signal.aborted) {
        onAbort()
      } else {
        signal.addEventListener('abort', onAbort, { once: true })
      }
    }
    req.on('error', (error) => {
      cleanup()
      reject(error)
    })
    req.on('close', cleanup)
    req.end(body)
  })
  return new Response(Readable.toWeb(res), {
    status: res.statusCode || 200,
    statusText: res.statusMessage || '',
    headers: res.headers,
  })
}

/**
 * Run the Doubao request in a clean child process. The host process's outbound
 * carrier can corrupt/deny this SSE request while plain Node succeeds, so the
 * worker is the production path; tests may inject fetchImpl instead.
 */
export function runDoubaoWorker(payload, { signal, timeoutMs = 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    let child
    try {
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
      for (const key of Object.keys(env)) {
        if (/^(https?_proxy|all_proxy|no_proxy|node_options)$/i.test(key)) delete env[key]
      }
      child = spawn(process.execPath, [WORKER_PATH], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      reject(error)
      return
    }
    let out = ''
    let err = ''
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
      fn(value)
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // ignore
      }
      finish(reject, new TtsError('synth_failed', { message: 'doubao worker timed out' }))
    }, Math.max(1000, timeoutMs))
    const onAbort = () => {
      try {
        child.kill()
      } catch {
        // ignore
      }
      finish(reject, new TtsError('synth_failed', { message: 'doubao worker aborted' }))
    }
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    child.stdout.on('data', (chunk) => {
      out += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk) => {
      if (err.length < 4000) err += chunk.toString('utf8')
    })
    child.on('error', (error) => finish(reject, error))
    child.stdin.on('error', () => {
      // EPIPE if the worker exits before reading stdin; the close handler reports it.
    })
    child.on('close', (code) => {
      if (settled) return
      const line = out
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .pop()
      let parsed
      try {
        parsed = JSON.parse(line || '')
      } catch {
        finish(reject, new Error(`doubao worker exited ${code}: ${(err || out).slice(0, 200)}`))
        return
      }
      finish(resolve, parsed)
    })
    try {
      child.stdin.end(JSON.stringify(payload))
    } catch (error) {
      finish(reject, error)
    }
  })
}

export async function synthesizeDoubao(input) {
  const {
    apiKey,
    text,
    voice,
    fetchImpl = globalThis.fetch,
    signal,
    timeoutMs = DOUBAO_TIMEOUT_MS,
    baseUrl = DOUBAO_BASE_URL,
  } = input || {}

  if (!apiKey) throw new TtsError('provider_not_configured', { message: 'no api key' })
  const value = typeof text === 'string' ? text.trim() : ''
  if (!value) throw new TtsError('empty_text')
  if (!voice) throw new TtsError('bad_voice', { message: 'no doubao voice' })
  if (typeof fetchImpl !== 'function') {
    throw new TtsError('synth_failed', { message: 'fetch is unavailable' })
  }

  const url = `${String(baseUrl).replace(/\/+$/, '')}${DOUBAO_ENDPOINT}`
  const body = {
    user: { uid: 'dsh-tts' },
    req_params: {
      text: value,
      speaker: voice,
      sample_rate: 24000,
    },
  }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, Math.max(1000, timeoutMs))
  const combined = combineSignals(controller.signal, signal)
  const chunks = []

  let response
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': apiKey,
        'X-Api-Resource-Id': DOUBAO_RESOURCE_ID,
        'X-Api-Request-Id': randomUUID(),
      },
      body: JSON.stringify(body),
      signal: combined,
    })
  } catch (error) {
    clearTimeout(timer)
    if (timedOut) throw new TtsError('synth_failed', { message: 'doubao timed out', cause: error })
    if (signal && signal.aborted) {
      throw new TtsError('synth_failed', { message: 'doubao aborted', cause: error })
    }
    throw new TtsError('synth_failed', { message: 'doubao request failed', cause: error })
  }

  if (!response.ok) {
    clearTimeout(timer)
    try {
      const detail = await response.text()
      const snippet = String(detail || '').slice(0, 200)
      const looksQuota = /quota|balance|余额|额度/i.test(snippet)
      const looksAuth = /auth|unauthor|token|签名|鉴权/i.test(snippet)
      if (looksQuota && response.status !== 401) {
        throw new TtsError('quota', { message: `doubao http ${response.status}` })
      }
      if (looksAuth) throw new TtsError('auth', { message: `doubao http ${response.status}` })
    } catch (error) {
      if (error instanceof TtsError) throw error
    }
    throw new TtsError(mapHttpStatus(response.status), {
      message: `doubao http ${response.status}`,
    })
  }

  const contentType = response.headers.get('content-type') || ''
  try {
    if (contentType.includes('application/json') && !contentType.includes('event-stream')) {
      const textBody = await response.text()
      let parsed
      try {
        parsed = JSON.parse(textBody)
      } catch (error) {
        throw new TtsError('synth_failed', { message: 'invalid doubao json', cause: error })
      }
      const code = parsed.code ?? parsed.status_code ?? 0
      if (code !== 0 && code !== 20000000) {
        throw new TtsError(mapBusinessError(Number(code), parsed.message ?? parsed.msg ?? ''), {
          message: `doubao api code ${code}: ${String(parsed.message ?? parsed.msg ?? '').slice(0, 120)}`,
        })
      }
      if (typeof parsed.data === 'string' && parsed.data) {
        chunks.push(Buffer.from(parsed.data, 'base64'))
      }
    } else if (contentType.startsWith('audio/')) {
      chunks.push(Buffer.from(await response.arrayBuffer()))
    } else {
      await consumeSse(response.body, (chunk) => chunks.push(chunk), combined)
    }
  } catch (error) {
    clearTimeout(timer)
    if (error instanceof TtsError) throw error
    if (timedOut) throw new TtsError('synth_failed', { message: 'doubao timed out', cause: error })
    if (signal && signal.aborted) {
      throw new TtsError('synth_failed', { message: 'doubao aborted', cause: error })
    }
    throw new TtsError('synth_failed', { message: 'doubao stream failed', cause: error })
  } finally {
    clearTimeout(timer)
  }

  if (chunks.length === 0) throw new TtsError('empty_audio', { message: 'no audio data returned' })
  const audio = Buffer.concat(chunks)
  return {
    audioBase64: audio.toString('base64'),
    mime: base64Mime(contentType),
    durationMs: estimateMs(value),
  }
}

/**
 * @param {object} options
 * @param {() => Promise<string|null>} options.readKey host-internal key reader
 * @param {() => Promise<{available:boolean,configured:boolean}>} [options.keyStatus]
 * @param {Function} [options.fetchImpl]
 * @param {ReturnType<import('../logger.js').createLogger>} [options.logger]
 */
export function createDoubaoProvider(options = {}) {
  const readKey = options.readKey
  const keyStatus = options.keyStatus
  const fetchImpl = options.fetchImpl || null
  const logger = options.logger

  return {
    id: 'doubao',
    async isReady() {
      if (typeof keyStatus !== 'function') {
        return { ready: false, reason: 'credential_storage_unavailable' }
      }
      const status = await keyStatus()
      if (!status.available) return { ready: false, reason: 'credential_storage_unavailable' }
      return status.configured ? { ready: true } : { ready: false, reason: 'no_key' }
    },
    async listVoices() {
      return DOUBAO_VOICES.map((voice) => ({ ...voice }))
    },
    async synthesize({ text, voice, signal } = {}) {
      if (typeof readKey !== 'function') {
        throw new TtsError('provider_not_configured', { message: 'no credential service' })
      }
      const apiKey = await readKey()
      if (!apiKey) throw new TtsError('provider_not_configured', { message: 'no api key' })
      const speaker = typeof voice === 'string' && voice.trim() ? voice.trim() : DOUBAO_VOICES[0].id
      let result
      if (fetchImpl) {
        result = await synthesizeDoubao({
          apiKey,
          text,
          voice: speaker,
          fetchImpl,
          signal,
        })
      } else {
        const workerResult = await runDoubaoWorker(
          { apiKey, text, voice: speaker },
          { signal },
        )
        if (!workerResult || workerResult.ok !== true) {
          const error = (workerResult && workerResult.error) || {}
          const code = ['auth', 'quota', 'rate_limited', 'empty_audio', 'empty_text', 'synth_failed'].includes(error.code)
            ? error.code
            : 'synth_failed'
          throw new TtsError(code, {
            message: String(error.message || 'doubao synthesis failed').slice(0, 200),
          })
        }
        const bytes = Buffer.from(workerResult.audioBase64 || '', 'base64')
        if (!bytes.length) throw new TtsError('empty_audio', { message: 'no audio data returned' })
        result = {
          audioBase64: workerResult.audioBase64,
          mime: workerResult.mime || 'audio/mpeg',
          durationMs: estimateMs(text),
        }
      }
      if (logger) logger.info('TTS_DOUBAO_SYNTHESIZED', { chars: String(text || '').length })
      return result
    },
    async diagnose() {
      const status =
        typeof keyStatus === 'function'
          ? await keyStatus()
          : { available: false, configured: false }
      if (!status.available) {
        return { ok: false, voices: DOUBAO_VOICES.length, reason: 'credential_storage_unavailable' }
      }
      if (!status.configured) {
        return { ok: false, voices: DOUBAO_VOICES.length, reason: 'no_key' }
      }
      return { ok: true, voices: DOUBAO_VOICES.length, reason: undefined }
    },
  }
}
