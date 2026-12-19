/**
 * Windows SAPI provider.
 *
 * Synthesis runs in a short-lived PowerShell process using System.Speech.
 * System.Speech has no 16 kHz WAV stream overload, so the script writes raw
 * 16 kHz / 16-bit / mono PCM through SetOutputToAudioStream and this module
 * prepends the 44-byte RIFF/WAVE header before returning base64.
 *
 * PowerShell is invoked with -EncodedCommand (UTF-16LE base64), which works
 * under the default restricted execution policy without weakening it.
 */

import { spawn } from 'node:child_process'
import { TtsError } from '../errors.js'
import { estimateMs } from '../segment.js'

const SAMPLE_RATE = 16000
const CHANNELS = 1
const BITS = 16
const BYTE_RATE = (SAMPLE_RATE * CHANNELS * BITS) / 8
const VOICE_CACHE_MS = 60_000
const LIST_TIMEOUT_MS = 20_000
const SYNTH_TIMEOUT_MS = 20_000
const MAX_STDOUT = 64 * 1024 * 1024

const LIST_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices() | ForEach-Object {
  $i = $_.VoiceInfo
  [Console]::Out.WriteLine('V:' + $_.Enabled + '|' + $i.Name + '|' + $i.Culture.Name + '|' + $i.Gender)
}
$s.Dispose()
`.trim()

function synthScript(textB64, voiceB64, rate, volume) {
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${textB64}'))
$voice = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${voiceB64}'))
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = ${rate}
$s.Volume = ${volume}
if ($voice.Length -gt 0) { $s.SelectVoice($voice) }
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${SAMPLE_RATE}, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$ms = New-Object System.IO.MemoryStream
$s.SetOutputToAudioStream($ms, $fmt)
$sw = [Diagnostics.Stopwatch]::StartNew()
$s.Speak($text)
$sw.Stop()
$s.Dispose()
$bytes = $ms.ToArray()
[Console]::Out.WriteLine('DTS:' + $sw.ElapsedMilliseconds + ':' + $bytes.Length)
[Console]::Out.WriteLine([Convert]::ToBase64String($bytes))
`.trim()
}

function encodePowerShell(script) {
  return Buffer.from(script, 'utf16le').toString('base64')
}

/** Build a 16-bit mono PCM WAV container. */
export function wavFromPcm(pcm, sampleRate = SAMPLE_RATE, channels = CHANNELS, bits = BITS) {
  const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm)
  const blockAlign = (channels * bits) / 8
  const byteRate = sampleRate * blockAlign
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bits, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

function settleOnce() {
  let done = false
  return {
    get done() {
      return done
    },
    claim() {
      if (done) return false
      done = true
      return true
    },
  }
}

/**
 * Run a PowerShell encoded command without a shell and without policy changes.
 * @returns {Promise<string>} stdout
 */
function runPowerShell(script, { signal, timeoutMs = SYNTH_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new TtsError('provider_not_configured', { message: 'system voices require Windows' }))
      return
    }
    if (signal && signal.aborted) {
      reject(new TtsError('synth_failed', { message: 'aborted before start' }))
      return
    }
    let child
    try {
      child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePowerShell(script)],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      )
    } catch (error) {
      reject(new TtsError('synth_failed', { message: 'failed to start PowerShell', cause: error }))
      return
    }

    const state = settleOnce()
    let stdout = ''
    let stderr = ''
    let killedFor = null
    const timer = setTimeout(() => {
      killedFor = 'timeout'
      try {
        child.kill()
      } catch {
        // ignore
      }
    }, Math.max(1000, timeoutMs))
    const onAbort = () => {
      killedFor = 'abort'
      try {
        child.kill()
      } catch {
        // ignore
      }
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })

    const cleanup = () => {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }

    child.stdout.on('data', (chunk) => {
      if (stdout.length + chunk.length > MAX_STDOUT) {
        killedFor = 'output'
        try {
          child.kill()
        } catch {
          // ignore
        }
        return
      }
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      if (!state.claim()) return
      cleanup()
      reject(new TtsError('synth_failed', { message: 'PowerShell spawn failed', cause: error }))
    })
    child.on('close', (code) => {
      if (!state.claim()) return
      cleanup()
      if (killedFor === 'abort') {
        reject(new TtsError('synth_failed', { message: 'synthesis aborted' }))
        return
      }
      if (killedFor) {
        reject(new TtsError('synth_failed', { message: `PowerShell stopped (${killedFor})` }))
        return
      }
      if (code !== 0) {
        reject(
          new TtsError('synth_failed', {
            message: `PowerShell exited ${code}: ${stderr.trim().slice(0, 200)}`,
          }),
        )
        return
      }
      resolve(stdout)
    })
  })
}

export function parseVoices(stdout) {
  const voices = []
  for (const line of String(stdout || '').split(/\r?\n/)) {
    if (!line.startsWith('V:')) continue
    const [enabled, name, locale, gender] = line.slice(2).split('|')
    if (enabled !== 'True' || !name) continue
    voices.push({
      id: name,
      name,
      locale: locale || '',
      gender: String(gender || '').toLowerCase() === 'female' ? 'female' : 'male',
    })
  }
  return voices
}

export function parseSynthesis(stdout) {
  const lines = String(stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  let synthMs = null
  let declaredBytes = null
  let base64 = ''
  for (const line of lines) {
    if (line.startsWith('DTS:')) {
      const [, ms, bytes] = line.split(':')
      synthMs = Number(ms)
      declaredBytes = Number(bytes)
    } else if (line.length > base64.length && /^[A-Za-z0-9+/=]+$/.test(line)) {
      base64 = line
    }
  }
  if (!base64) throw new TtsError('synth_failed', { message: 'empty synthesis output' })
  let pcm
  try {
    pcm = Buffer.from(base64, 'base64')
  } catch (error) {
    throw new TtsError('synth_failed', { message: 'invalid synthesis output', cause: error })
  }
  if (pcm.length === 0) throw new TtsError('synth_failed', { message: 'empty PCM' })
  if (Number.isFinite(declaredBytes) && declaredBytes !== pcm.length) {
    throw new TtsError('synth_failed', { message: 'PCM length mismatch' })
  }
  return { pcm, synthMs: Number.isFinite(synthMs) ? synthMs : null }
}

function clampInt(value, min, max, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

/**
 * @param {object} [options]
 * @param {(script:string, opts:object)=>Promise<string>} [options.runner] test seam
 * @param {ReturnType<import('../logger.js').createLogger>} [options.logger]
 */
export function createSapiProvider(options = {}) {
  const runner = options.runner || ((script, opts) => runPowerShell(script, opts))
  const logger = options.logger
  let cache = null
  let cacheAt = 0

  async function listVoices(force = false) {
    const now = Date.now()
    if (!force && cache && now - cacheAt < VOICE_CACHE_MS) return cache
    let stdout
    try {
      stdout = await runner(LIST_SCRIPT, { timeoutMs: LIST_TIMEOUT_MS })
    } catch (error) {
      if (logger) logger.warn('TTS_SAPI_VOICES_FAILED', { code: error && error.code })
      throw new TtsError('provider_not_configured', {
        message: 'cannot enumerate system voices',
        cause: error,
      })
    }
    const voices = parseVoices(stdout)
    cache = voices
    cacheAt = now
    return voices
  }

  async function resolveVoice(requested) {
    const voices = await listVoices()
    if (voices.length === 0) {
      throw new TtsError('provider_not_configured', { message: 'no system voices installed' })
    }
    const wanted = typeof requested === 'string' ? requested.trim() : ''
    if (!wanted) return voices[0].id
    const match = voices.find((voice) => voice.id === wanted)
    if (!match) throw new TtsError('bad_voice', { message: 'system voice not installed' })
    return match.id
  }

  return {
    id: 'sapi',
    async isReady() {
      try {
        const voices = await listVoices()
        return { ready: voices.length > 0, ...(voices.length ? {} : { reason: 'no_voices' }) }
      } catch (error) {
        return { ready: false, reason: error instanceof TtsError ? 'no_voices' : 'unavailable' }
      }
    },
    listVoices,
    async synthesize({ text, voice, rate, signal } = {}) {
      const value = typeof text === 'string' ? text.trim() : ''
      if (!value) throw new TtsError('empty_text')
      const selected = await resolveVoice(voice)
      const rateValue = clampInt(rate, -10, 10, 0)
      const textB64 = Buffer.from(value, 'utf8').toString('base64')
      const voiceB64 = Buffer.from(selected, 'utf8').toString('base64')
      const stdout = await runner(synthScript(textB64, voiceB64, rateValue, 100), {
        timeoutMs: SYNTH_TIMEOUT_MS,
        signal,
      })
      const { pcm, synthMs } = parseSynthesis(stdout)
      const wav = wavFromPcm(pcm)
      return {
        audioBase64: wav.toString('base64'),
        mime: 'audio/wav',
        durationMs: Math.round((pcm.length / BYTE_RATE) * 1000) || estimateMs(value),
        synthMs,
      }
    },
    async diagnose() {
      try {
        const voices = await listVoices(true)
        return {
          ok: voices.length > 0,
          voices: voices.length,
          engine: 'System.Speech',
          format: `${SAMPLE_RATE}Hz/16-bit/mono`,
          ...(voices.length ? {} : { reason: 'no_voices' }),
        }
      } catch {
        return { ok: false, voices: 0, reason: 'unavailable' }
      }
    },
  }
}
