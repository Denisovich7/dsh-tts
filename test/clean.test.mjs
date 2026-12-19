import { test } from 'node:test'
import assert from 'node:assert/strict'

import { clean } from '../src/clean.js'

test('empty and non-string inputs become empty strings', () => {
  assert.equal(clean(''), '')
  assert.equal(clean('   \n\t '), '')
  assert.equal(clean(null), '')
  assert.equal(clean(undefined), '')
  assert.equal(clean(42), '')
})

test('removes fenced and inline code', () => {
  const input = '前文\n```js\nconst x = 1\n```\n中间 `inline()` 后文'
  assert.equal(clean(input), '前文\n中间 后文')
  assert.equal(clean('a ~~~\ncode\n~~~ b'), 'a\nb')
})

test('keeps link text and drops destinations and bare URLs', () => {
  assert.equal(clean('见 [文档](https://example.com/a?b=1) 与 https://x.test/path。'), '见 文档 与 。')
  assert.equal(clean('<https://example.com>'), '')
  assert.equal(clean('![图片](https://example.com/a.png)文字'), '文字')
})

test('drops HTML tags but keeps generic type syntax', () => {
  assert.equal(clean('<p>段落<strong>重点</strong></p>'), '段落重点')
  assert.equal(clean('Vec<String> 与 HashMap<K, V>'), 'Vec<String> 与 HashMap<K, V>')
  assert.equal(clean('a < b > c'), 'a < b > c')
})

test('drops table rows and horizontal rules', () => {
  const input = '表头\n| a | b |\n| --- | --- |\n| 1 | 2 |\n---\n正文'
  assert.equal(clean(input), '表头\n正文')
})

test('strips headings, quotes and list markers', () => {
  const input = '# 标题\n\n> 引用\n\n- 第一\n1. 第二\n* 第三'
  assert.equal(clean(input), '标题\n引用\n第一\n第二\n第三')
})

test('unwraps emphasis with word boundaries only', () => {
  assert.equal(clean('**加粗** 和 *斜体*'), '加粗 和 斜体')
  assert.equal(clean('say snake_case and 2*3*4'), 'say snake_case and 2*3*4')
})

test('collapses whitespace and blank lines', () => {
  assert.equal(clean('a   b\n\n\n c\t\t d'), 'a b\nc d')
})

test('falls back to empty when only markup remains', () => {
  assert.equal(clean('```\ncode\n```\n\nhttps://example.com\n'), '')
})
