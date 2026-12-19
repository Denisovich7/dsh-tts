/**
 * Markdown cleaner (pure): turn an answer into something worth reading aloud.
 * Whole code blocks and table rows are dropped, link text survives, URLs and
 * markup do not.
 */

const RE_FENCE_TILDE = /~~~[\s\S]*?~~~/g
const RE_FENCE = /```[\s\S]*?```/g
const RE_INLINE_CODE = /`[^`\n]*`/g
const RE_IMAGE = /!\[[^\]]*\]\([^)]*\)/g
const RE_LINK = /\[([^\]]+)\]\([^)]*\)/g
const RE_AUTOLINK = /<https?:\/\/[^>]+>/g
const RE_URL = /https?:\/\/[^\s)\]>，。；！？]+/g
// Only known HTML tags: keeps generics such as `Vec<String>` intact.
const HTML_TAGS =
  'a|abbr|address|area|article|aside|audio|b|base|bdi|bdo|blockquote|body|br|button|canvas|caption|cite|code|col|colgroup|data|datalist|dd|del|details|dfn|dialog|div|dl|dt|em|embed|fieldset|figcaption|figure|footer|form|h[1-6]|head|header|hgroup|hr|html|i|iframe|img|input|ins|kbd|label|legend|li|link|main|map|mark|menu|meta|meter|nav|noscript|object|ol|optgroup|option|output|p|param|picture|pre|progress|q|rp|rt|ruby|s|samp|script|section|select|slot|small|source|span|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|time|title|tr|track|u|ul|var|video|wbr|path|circle|rect|line|polyline|polygon|defs|g|symbol|use'
const RE_HTML = new RegExp(`<\\/?(?:${HTML_TAGS})(?:\\s[^>]*)?>`, 'gi')
const RE_TABLE_ROW = /^[ \t]*\|.*\|[ \t]*$/gm
const RE_TABLE_SEP = /^[ \t]*\|?[ \t:|-]{3,}\|?[ \t]*$/gm
const RE_HR = /^[ \t]*([-*_][ \t]*){3,}$/gm
const RE_HEADING = /^[ \t]{0,3}#{1,6}[ \t]+/gm
const RE_QUOTE = /^[ \t]{0,3}>[ \t]?/gm
const RE_LIST = /^[ \t]{0,6}(?:[-*+]|\d{1,3}[.)])[ \t]+/gm
// Emphasis needs a boundary on both sides, so snake_case / 2*3*4 survive.
const RE_EMPH = /(?<![A-Za-z0-9])(\*\*|__)(?=\S)([\s\S]*?\S)\1(?![A-Za-z0-9])/g
const RE_EMPH_SINGLE = /(?<![A-Za-z0-9])(\*|_)(?=\S)([^*_\n]*?\S)\1(?![A-Za-z0-9])/g

/**
 * @param {string} input Markdown source
 * @returns {string} speakable text; empty when everything was filtered out
 */
export function clean(input) {
  if (typeof input !== 'string' || input.trim() === '') return ''
  let s = input.replace(/\r\n?/g, '\n')
  s = s.replace(RE_FENCE_TILDE, '\n').replace(RE_FENCE, '\n')
  s = s.replace(RE_TABLE_ROW, '\n').replace(RE_TABLE_SEP, '\n')
  s = s.replace(RE_HR, '\n')
  s = s.replace(RE_IMAGE, '')
  s = s.replace(RE_LINK, '$1')
  s = s.replace(RE_AUTOLINK, '')
  s = s.replace(RE_INLINE_CODE, '')
  s = s.replace(RE_URL, '')
  s = s.replace(RE_HTML, '')
  s = s.replace(RE_HEADING, '').replace(RE_QUOTE, '').replace(RE_LIST, '')
  s = s.replace(RE_EMPH, '$2').replace(RE_EMPH_SINGLE, '$2')
  s = s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n')
  return s.trim()
}
