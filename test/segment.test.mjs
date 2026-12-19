import { test } from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_MAX_CHARS, estimateMs, segment } from '../src/segment.js'

test('empty input yields no segments', () => {
  assert.deepEqual(segment(''), { segments: [], forcedSplits: 0 })
  assert.deepEqual(segment('   '), { segments: [], forcedSplits: 0 })
  assert.deepEqual(segment(null), { segments: [], forcedSplits: 0 })
})

test('default limit is 300 characters', () => {
  assert.equal(DEFAULT_MAX_CHARS, 300)
  const text = '短句。'.repeat(500)
  const { segments } = segment(text)
  assert.ok(segments.length > 1)
  for (const part of segments) assert.ok(part.length <= 300)
})

test('prefers sentence boundaries', () => {
  const sentences = ['第一句话一二三四五六七。', '第二句话一二三四五六七！', '第三句话一二三四五六七？']
  const { segments, forcedSplits } = segment(sentences.join(''), 20)
  assert.deepEqual(segments, sentences)
  assert.equal(forcedSplits, 0)
})

test('packs short sentences up to the limit', () => {
  const { segments } = segment('一二三。'.repeat(6), 20)
  assert.deepEqual(segments, ['一二三。'.repeat(5), '一二三。'])
})

test('hard-splits an over-long sentence without punctuation', () => {
  const text = '字'.repeat(55)
  const { segments, forcedSplits } = segment(text, 20)
  assert.deepEqual(segments, ['字'.repeat(20), '字'.repeat(20), '字'.repeat(15)])
  assert.equal(forcedSplits, 3)
})

test('clamps the limit to at least 20 characters', () => {
  const text = '字'.repeat(45)
  const { segments } = segment(text, 5)
  for (const part of segments) assert.ok(part.length <= 20)
})

test('newline-separated short lines stay within one segment', () => {
  const { segments } = segment('第一行\n第二行', 300)
  assert.equal(segments.length, 1)
  assert.equal(segments.join(''), '第一行第二行')
  assert.ok(segments[0].length <= 300)
})

test('estimateMs is bounded and grows with length', () => {
  assert.equal(estimateMs(''), 300)
  assert.ok(estimateMs('字'.repeat(100)) > estimateMs('字'.repeat(10)))
  assert.ok(estimateMs('abc', 0) >= 300)
})
