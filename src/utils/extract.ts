// ウィキペディア本文のテキスト（exsectionformat=wiki）を、冒頭と節に分ける。
// 文章の要約・書き換えはしない（取得した文をそのまま表示する）。

import type { ArticleSection, ArticleText } from '../types/models'

export type { ArticleSection, ArticleText }

/** 概要として表示しない節（参照情報・一覧など） */
const SKIP_HEADINGS = [
  /^脚注/, /^注釈/, /^出典/, /^参考/, /^関連項目/, /^外部リンク/, /^関連文献/, /^文献/, /^注$/, /^参照/,
  /^references?$/i, /^notes?$/i, /^see also$/i, /^external links?$/i, /^further reading$/i, /^bibliography$/i, /^sources?$/i, /^citations?$/i,
]

const HEADING = /^(={2,6})\s*(.+?)\s*\1\s*$/

const toParagraphs = (lines: string[]) => lines.map((l) => l.trim()).filter(Boolean)

export function parseArticleText(text: string | undefined): ArticleText {
  const intro: string[] = []
  const sections: ArticleSection[] = []
  let current: { heading: string; level: number; lines: string[] } | undefined
  /** 除外した節の中の小見出しも除外する */
  let skipLevel: number | undefined
  const flush = () => {
    if (current) {
      const paragraphs = toParagraphs(current.lines)
      sections.push({ heading: current.heading, level: current.level, paragraphs })
    }
  }
  for (const line of (text ?? '').split('\n')) {
    const m = line.match(HEADING)
    if (m) {
      const level = m[1].length
      const heading = m[2]
      flush()
      current = undefined
      if (skipLevel !== undefined && level > skipLevel) continue
      skipLevel = undefined
      if (SKIP_HEADINGS.some((r) => r.test(heading))) { skipLevel = level; continue }
      current = { heading, level, lines: [] }
      continue
    }
    if (skipLevel !== undefined) continue
    if (current) current.lines.push(line)
    else intro.push(line)
  }
  flush()
  return { intro: toParagraphs(intro), sections: sections.filter((s) => s.paragraphs.length > 0 || hasChildContent(s, sections)) }
}

/** 本文のない見出し（直後に小見出しが続くもの）は、小見出しに本文があれば残す */
function hasChildContent(s: ArticleSection, all: ArticleSection[]): boolean {
  const i = all.indexOf(s)
  for (let j = i + 1; j < all.length && all[j].level > s.level; j++) if (all[j].paragraphs.length) return true
  return false
}

/**
 * 冒頭と節を、合計の文字数が limit に達するまで取り出す。
 * 段落の途中では切らない（最初の段落だけは必ず含める）。
 */
export function takeArticleText(a: ArticleText, limit: number): { intro: string[]; sections: ArticleSection[]; truncated: boolean } {
  let used = 0
  const intro: string[] = []
  for (const p of a.intro) {
    if (used > 0 && used + p.length > limit) return { intro, sections: [], truncated: true }
    intro.push(p); used += p.length
  }
  const sections: ArticleSection[] = []
  for (const s of a.sections) {
    const paragraphs: string[] = []
    for (const p of s.paragraphs) {
      if (used + p.length > limit && used > 0) {
        if (paragraphs.length) sections.push({ ...s, paragraphs })
        return { intro, sections, truncated: true }
      }
      paragraphs.push(p); used += p.length
    }
    sections.push({ ...s, paragraphs })
  }
  // 末尾の本文のない見出しは表示しない
  while (sections.length && sections[sections.length - 1].paragraphs.length === 0) sections.pop()
  return { intro, sections, truncated: false }
}
