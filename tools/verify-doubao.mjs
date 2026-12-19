#!/usr/bin/env node
/**
 * Manual Doubao Seed TTS smoke test.
 *
 * Key resolution order:
 *   1. DOUBAO_API_KEY / DOUBAO_KEY environment variable
 *   2. the `dsh-tts/doubao` api-key record in $DSH_HOME/.credentials.yaml
 *
 * The key is never printed. Without a key the tool prints NOT RUN and exits 2
 * so the build report can record "needs key" rather than a fake success.
 *
 * Usage:
 *   node tools/verify-doubao.mjs [--text "你好…"] [--voice <voice_type>]
 *        [--out <file.mp3>] [--credentials <path>] [--timeout <ms>]
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { DOUBAO_VOICES, synthesizeDoubao } from '../src/providers/doubao.js'

function parseArgs(argv) {
  const options = {
    text: '这是一段二十个字以上的豆包语音合成验证文本。',
    voice: DOUBAO_VOICES[0].id,
    out: '',
    credentials: '',
    timeout: 15000,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      options.help = true
    } else if (arg === '--text') {
      options.text = argv[++i] || ''
    } else if (arg === '--voice') {
      options.voice = argv[++i] || options.voice
    } else if (arg === '--out') {
      options.out = argv[++i] || ''
    } else if (arg === '--credentials') {
      options.credentials = argv[++i] || ''
    } else if (arg === '--timeout') {
      const n = Number(argv[++i])
      if (Number.isFinite(n) && n > 0) options.timeout = n
    } else {
      throw new Error(`unknown argument: ${arg}`)
    }
  }
  return options
}

function unquote(value) {
  const s = String(value || '').trim()
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1)
  }
  return s
}

/**
 * Minimal parser for the v1 credential file shape:
 *   refs:
 *     dsh-tts/doubao: record-id
 *   records:
 *     record-id:
 *       kind: api-key
 *       key: sk-...
 */
export function parseCredentialYaml(text) {
  const refs = {}
  const records = {}
  let section = null
  let recordId = null
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue
    const indent = rawLine.match(/^[ \t]*/)[0].length
    const line = rawLine.trim()
    if (indent === 0) {
      section = line === 'refs:' ? 'refs' : line === 'records:' ? 'records' : null
      recordId = null
      continue
    }
    if (section === 'refs') {
      const match = line.match(/^([^:]+):\s*(.*)$/)
      if (match) refs[unquote(match[1])] = unquote(match[2])
      continue
    }
    if (section === 'records') {
      if (indent <= 2) {
        const match = line.match(/^([^:]+):\s*(.*)$/)
        recordId = match ? unquote(match[1]) : null
        if (recordId && !records[recordId]) records[recordId] = {}
        if (recordId && match && match[2].trim() === '{}') records[recordId] = {}
        continue
      }
      if (recordId) {
        const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
        if (match) records[recordId][match[1]] = unquote(match[2])
      }
    }
  }
  return { refs, records }
}

export function keyFromCredentialText(text) {
  const { refs, records } = parseCredentialYaml(text)
  const ref = refs['dsh-tts/doubao']
  const candidates = []
  if (ref && records[ref]) candidates.push(records[ref])
  if (records['dsh-tts/doubao']) candidates.push(records['dsh-tts/doubao'])
  for (const record of candidates) {
    if (record && record.kind === 'api-key' && typeof record.key === 'string' && record.key) {
      return record.key
    }
  }
  return ''
}

async function readCredentialKey(explicitPath) {
  const file =
    explicitPath ||
    path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), '.credentials.yaml')
  try {
    const text = await fs.readFile(file, 'utf8')
    return keyFromCredentialText(text) || ''
  } catch {
    return ''
  }
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(String(error.message || error))
    process.exitCode = 1
    return
  }
  if (options.help) {
    console.log('Usage: node tools/verify-doubao.mjs [--text ...] [--voice ...] [--out ...]')
    return
  }

  const envKey = process.env.DOUBAO_API_KEY || process.env.DOUBAO_KEY || ''
  const key = envKey || (await readCredentialKey(options.credentials))
  if (!key) {
    console.log('NOT RUN: no Doubao API key found.')
    console.log('Set DOUBAO_API_KEY (or DOUBAO_KEY), or store the dsh-tts/doubao api-key')
    console.log('record in $DSH_HOME/.credentials.yaml. Needs key; no request was made.')
    process.exitCode = 2
    return
  }

  const text = String(options.text || '').trim()
  if (!text) {
    console.error('Text is empty.')
    process.exitCode = 1
    return
  }

  console.log(`Doubao smoke test: ${text.length} chars, voice=${options.voice}`)
  const started = Date.now()
  try {
    const result = await synthesizeDoubao({
      apiKey: key,
      text,
      voice: options.voice,
      timeoutMs: options.timeout,
    })
    const elapsed = Date.now() - started
    const bytes = Buffer.from(result.audioBase64, 'base64')
    if (bytes.length === 0) throw new Error('empty audio')
    console.log(`OK: ${bytes.length} bytes, mime=${result.mime}, elapsed=${elapsed}ms`)
    if (options.out) {
      await fs.writeFile(options.out, bytes)
      console.log(`Wrote ${options.out}`)
    }
    console.log('DOUBAO VERIFY PASSED')
  } catch (error) {
    console.error(`FAILED: code=${error && error.code ? error.code : 'unknown'}`)
    const safe = String(error && error.message ? error.message : '').slice(0, 200)
    if (safe) console.error(`detail: ${safe}`)
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
