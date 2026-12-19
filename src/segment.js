/**
 * Sentence segmenter (pure).
 * Each segment stays within maxChars; sentence enders are preferred and an
 * over-long sentence without punctuation is hard-split.
 */

export const DEFAULT_MAX_CHARS = 300

const SENTENCE_RE = /[^。！？!?；;…\n]*[。！？!?；;…]+|[^。！？!?；;…\n]+/g

/**
 * @param {string} text cleaned text
 * @param {number} [maxChars] maximum characters per segment
 * @returns {{segments: string[], forcedSplits: number}}
 */
export function segment(text, maxChars = DEFAULT_MAX_CHARS) {
  const limit = Math.max(20, Math.floor(Number(maxChars) || DEFAULT_MAX_CHARS))
  const src = typeof text === 'string' ? text : ''
  if (!src.trim()) return { segments: [], forcedSplits: 0 }

  const sentences = (src.match(SENTENCE_RE) || []).map((s) => s.trim()).filter(Boolean)
  const segments = []
  let forcedSplits = 0
  let buf = ''

  const push = () => {
    const t = buf.trim()
    if (t) segments.push(t)
    buf = ''
  }

  for (const sentence of sentences) {
    if (sentence.length > limit) {
      push()
      for (let i = 0; i < sentence.length; i += limit) {
        segments.push(sentence.slice(i, i + limit))
        forcedSplits += 1
      }
      continue
    }
    if (buf.length + sentence.length <= limit) {
      buf += sentence
    } else {
      push()
      buf = sentence
    }
  }
  push()
  return { segments, forcedSplits }
}

/**
 * Rough playback estimate in ms. Chinese at 4.2 chars/s; capped at 300 ms min.
 * @param {string} text
 * @param {number} [charsPerSecond]
 */
export function estimateMs(text, charsPerSecond = 4.2) {
  const s = typeof text === 'string' ? text : ''
  const cps = charsPerSecond > 0 ? charsPerSecond : 4.2
  return Math.max(300, Math.round((s.length / cps) * 1000))
}
