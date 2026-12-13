import { describe, expect, it } from 'vitest'
import { parseArticleText, takeArticleText } from '../../src/utils/extract'

const TEXT = `冒頭の段落1。
冒頭の段落2。

== 生涯 ==
生涯の段落。

=== 幼少期 ===
幼少期の段落。

== 評価 ==

=== 後世の評価 ===
評価の段落。

== 脚注 ==
注釈の文。
=== 出典 ===
出典の文。

== 関連項目 ==
* 項目

== External links ==
link`

describe('ウィキペディア本文の分割', () => {
  it('冒頭と節に分け、脚注・関連項目などの節（その小見出しも）を除く', () => {
    const a = parseArticleText(TEXT)
    expect(a.intro).toEqual(['冒頭の段落1。', '冒頭の段落2。'])
    expect(a.sections.map((s) => `${s.level}:${s.heading}`)).toEqual(['2:生涯', '3:幼少期', '2:評価', '3:後世の評価'])
    expect(a.sections[0].paragraphs).toEqual(['生涯の段落。'])
    const all = JSON.stringify(a)
    expect(all).not.toContain('注釈の文')
    expect(all).not.toContain('出典の文')
    expect(all).not.toContain('項目')
  })
  it('空や未取得でも落ちない', () => {
    expect(parseArticleText(undefined)).toEqual({ intro: [], sections: [] })
  })
  it('文字数の上限で、段落の途中では切らずに打ち切る', () => {
    const a = parseArticleText(TEXT)
    const short = takeArticleText(a, 15)
    expect(short.intro).toEqual(['冒頭の段落1。', '冒頭の段落2。'])
    expect(short.sections).toEqual([])
    expect(short.truncated).toBe(true)
    const all = takeArticleText(a, 10_000)
    expect(all.truncated).toBe(false)
    expect(all.sections).toHaveLength(4)
  })
  it('最初の段落が上限より長くても表示する', () => {
    const r = takeArticleText({ intro: ['あ'.repeat(50)], sections: [] }, 10)
    expect(r.intro).toHaveLength(1)
  })
})
