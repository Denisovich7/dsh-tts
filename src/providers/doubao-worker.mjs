/**
 * Doubao TTS worker (runs under ELECTRON_RUN_AS_NODE=1 or plain node).
 *
 * The DSH host process carries outbound fetch through a carrier that makes the
 * Doubao SSE endpoint answer 45002001 ("No readable text") for a request that
 * succeeds byte-for-byte from a plain Node process. This worker runs the same
 * request in a clean child process and returns base64 audio on stdout.
 *
 * Input (stdin JSON): { apiKey, text, voice, baseUrl? }
 * Output (stdout JSON): { ok: true, audioBase64, mime } | { ok: false, error }
 */

import { randomUUID } from 'node:crypto'

const ENDPOINT = '/api/v3/tts/unidirectional/sse'
const DEFAULT_BASE = 'https://openspeech.bytedance.com'
const TIMEOUT_MS = 45_000

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = []
    process.stdin.on('data', (chunk) => chunks.push(chunk))
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    process.stdin.on('error', reject)
  })
}

function fail(code, message) {
  process.stdout.write(JSON.stringify({ ok: false, error: { code, message } }))
  process.exit(0)
}

async function main() {
  let input
  try {
    input = JSON.parse((await readStdin()) || '{}')
  } catch {
    return fail('synth_failed', 'invalid worker input')
  }
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey : ''
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  const voice = typeof input.voice === 'string' ? input.voice.trim() : ''
  if (!apiKey) return fail('provider_not_configured', 'no api key')
  if (!text) return fail('empty_text', 'empty text')
  if (!voice) return fail('bad_voice', 'no doubao voice')

  const base = typeof input.baseUrl === 'string' && input.baseUrl ? input.baseUrl : DEFAULT_BASE
  const url = `${base.replace(/\/+$/, '')}${ENDPOINT}`
  const body = {
    user: { uid: 'dsh-tts' },
    req_params: {
      text,
      speaker: voice,
      sample_rate: 24000,
    },
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'x-api-resource-id': 'seed-tts-2.0',
        'x-api-request-id': randomUUID(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      return fail(res.status === 401 || res.status === 403 ? 'auth' : 'synth_failed', `http ${res.status} ${detail.slice(0, 160)}`)
    }
    const raw = await res.text()
    const audio = []
    for (const line of raw.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue
      let parsed
      try {
        parsed = JSON.parse(line.slice(5).trim())
      } catch {
        continue
      }
      const code = parsed.code ?? parsed.status_code ?? 0
      if (code !== 0 && code !== 20000000) {
        return fail(
          'synth_failed',
          `doubao api code ${code}: ${String(parsed.message ?? parsed.msg ?? '').slice(0, 120)}; text=${text.length} body=${JSON.stringify(body).length}`,
        )
      }
      if (typeof parsed.data === 'string' && parsed.data) audio.push(Buffer.from(parsed.data, 'base64'))
    }
    if (audio.length === 0) return fail('synth_failed', 'no audio data returned')
    const bytes = Buffer.concat(audio)
    process.stdout.write(JSON.stringify({ ok: true, audioBase64: bytes.toString('base64'), mime: 'audio/mpeg' }))
    process.exit(0)
  } catch (error) {
    return fail('synth_failed', error && error.message ? error.message.slice(0, 160) : 'doubao request failed')
  } finally {
    clearTimeout(timer)
  }
}

main()
