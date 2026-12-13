import type { CategoryId, WikiLang } from '../types/models'

// 画面遷移先の組み立て（HashRouter 内のパス）

export function searchPath(q: string, lang: WikiLang, cat?: CategoryId): string {
  const p = new URLSearchParams()
  if (q) p.set('q', q)
  p.set('lang', lang)
  if (cat) p.set('cat', cat)
  return `/search?${p.toString()}`
}

export function entityPath(lang: WikiLang, title: string): string {
  return `/wiki/${lang}/${encodeURIComponent(title)}`
}

export function graphPath(lang: WikiLang, title: string): string {
  return `/graph/${lang}/${encodeURIComponent(title)}`
}

/** 年表（compare: 比べる項目の QID） */
export function timelinePath(lang: WikiLang, title: string, compare: string[] = []): string {
  const base = `/timeline/${lang}/${encodeURIComponent(title)}`
  return compare.length ? `${base}?with=${compare.join(',')}` : base
}

export function mapPath(lang: WikiLang, title: string): string {
  return `/map/${lang}/${encodeURIComponent(title)}`
}

/** 比較（QID の一覧） */
export function comparePath(qids: string[] = []): string {
  return qids.length ? `/compare?items=${qids.join(',')}` : '/compare'
}

/** ランキング（テンプレート） */
export function rankingPath(templateId?: string): string {
  return templateId ? `/ranking?t=${encodeURIComponent(templateId)}` : '/ranking'
}

/** 知識マップ（一覧・編集） */
export const knowledgeMapsPath = () => '/knowledge-maps'
export const knowledgeMapPath = (id: string) => `/knowledge-maps/${encodeURIComponent(id)}`

/** 横断検索（複数の情報源） */
export function sourcesPath(q: string, lang: WikiLang, tab?: string): string {
  const p = new URLSearchParams()
  if (q) p.set('q', q)
  p.set('lang', lang)
  if (tab) p.set('tab', tab)
  return `/sources?${p.toString()}`
}

/** 条件検索（テンプレートと入力値を指定して実行する） */
export function queryPath(templateId: string, params: Record<string, string> = {}, run = false): string {
  const p = new URLSearchParams({ t: templateId, ...params })
  if (run) p.set('go', '1')
  return `/query?${p.toString()}`
}

export const isWikiLang = (v: unknown): v is WikiLang => v === 'ja' || v === 'en'
