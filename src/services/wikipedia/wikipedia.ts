import { API_CONFIG, ENDPOINTS } from '../../config/apiConfig'
import type { WikiLang } from '../../types/models'
import { fetchJson, mediaWikiUrl } from '../http/httpClient'
import { chunk, parseMediaWiki } from '../mediawiki'
import { pagesQuerySchema, searchListSchema, type RawPage } from './schemas'

/** 一覧表示用に 1 回でまとめて取得するページ情報 */
const LIST_PROPS = {
  prop: 'pageprops|pageimages|description|extracts',
  ppprop: 'wikibase_item|disambiguation',
  piprop: 'name',
  // 自由ライセンスの画像だけを候補にする（最終判定は Commons のメタデータで行う）
  pilicense: 'free',
  exintro: 1,
  explaintext: 1,
  exchars: 160,
  exlimit: 'max',
} as const

/** タイトルの一覧からページ情報を取得し、入力の順序で返す（resolveRedirects でリダイレクトを解決） */
export async function fetchPagesByTitles(lang: WikiLang, titles: string[], signal?: AbortSignal, resolveRedirects = false): Promise<RawPage[]> {
  const out = new Map<string, RawPage>()
  for (const group of chunk(titles, 20)) {
    const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), { action: 'query', titles: group.join('|'), redirects: resolveRedirects ? 1 : undefined, ...LIST_PROPS })
    const data = parseMediaWiki(pagesQuerySchema, await fetchJson(url, { signal }))
    const rename = new Map<string, string>()
    for (const n of data.query?.normalized ?? []) rename.set(n.from, n.to)
    for (const r of data.query?.redirects ?? []) {
      // 正規化の後にリダイレクトが続く場合もたどる
      for (const [from, to] of rename) if (to === r.from) rename.set(from, r.to)
      rename.set(r.from, r.to)
    }
    for (const p of data.query?.pages ?? []) out.set(p.title, p)
    for (const t of group) {
      const key = rename.get(t) ?? t
      const page = out.get(key)
      if (page && key !== t) out.set(t, page)
    }
  }
  return titles.map((t) => out.get(t)).filter((p): p is RawPage => !!p && !p.missing && !p.invalid)
}

export interface WikipediaSearchPage {
  pages: RawPage[]
  totalHits?: number
  /** 検索語の修正候補（もしかして） */
  suggestion?: string
  nextOffset?: number
}

/** キーワード検索（全文検索）。結果にはページ情報も付ける */
export async function searchWikipedia(
  lang: WikiLang,
  query: string,
  offset = 0,
  signal?: AbortSignal,
): Promise<WikipediaSearchPage> {
  const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
    action: 'query',
    list: 'search',
    srsearch: query,
    srlimit: API_CONFIG.searchLimit,
    sroffset: offset || undefined,
    srinfo: 'totalhits|suggestion',
    srprop: '',
    srnamespace: 0,
  })
  const data = parseMediaWiki(searchListSchema, await fetchJson(url, { signal }))
  const titles = data.query?.search.map((s) => s.title) ?? []
  // 1 ページ目は、入力と同じ名前の記事（リダイレクト先を含む）があれば先頭に置く
  const withExact = offset === 0 && query.length <= 100 ? [query, ...titles.filter((t) => t !== query)] : titles
  const fetched = withExact.length ? await fetchPagesByTitles(lang, withExact, signal, offset === 0) : []
  const seen = new Set<string>()
  const pages = fetched.filter((p) => (seen.has(p.title) ? false : (seen.add(p.title), true)))
  return {
    pages,
    totalHits: data.query?.searchinfo?.totalhits,
    suggestion: data.query?.searchinfo?.suggestion,
    nextOffset: data.continue?.sroffset,
  }
}

export interface Suggestion {
  title: string
  description?: string
}

/** 入力途中の検索候補（前方一致） */
export async function suggestWikipedia(lang: WikiLang, prefix: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
    action: 'query',
    generator: 'prefixsearch',
    gpssearch: prefix,
    gpslimit: 8,
    gpsnamespace: 0,
    prop: 'description',
  })
  const data = parseMediaWiki(pagesQuerySchema, await fetchJson(url, { signal }))
  return (data.query?.pages ?? [])
    .slice()
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => ({ title: p.title, description: p.description }))
}

/** 詳細表示用のページ情報（リダイレクトは解決する） */
export async function fetchPageDetail(lang: WikiLang, title: string, signal?: AbortSignal): Promise<RawPage | undefined> {
  const otherLang = lang === 'ja' ? 'en' : 'ja'
  const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
    action: 'query',
    titles: title,
    redirects: 1,
    prop: 'extracts|pageprops|pageimages|langlinks|description|info|categories',
    ppprop: 'wikibase_item|disambiguation',
    // 概要を詳しく表示するため、冒頭だけでなく本文を見出し付き（== 見出し ==）のテキストで取得する
    explaintext: 1,
    exsectionformat: 'wiki',
    piprop: 'name',
    pilicense: 'free',
    lllang: otherLang,
    inprop: 'url',
    clshow: '!hidden',
    cllimit: 30,
  })
  const data = parseMediaWiki(pagesQuerySchema, await fetchJson(url, { signal }))
  const page = data.query?.pages?.[0]
  if (!page || page.missing || page.invalid) return undefined
  return page
}

/** 関連記事（CirrusSearch の morelike: 検索） */
export async function fetchRelatedPages(lang: WikiLang, title: string, signal?: AbortSignal): Promise<RawPage[]> {
  const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
    action: 'query',
    list: 'search',
    srsearch: `morelike:${title}`,
    srlimit: API_CONFIG.relatedLimit,
    srprop: '',
    srnamespace: 0,
  })
  const data = parseMediaWiki(searchListSchema, await fetchJson(url, { signal }))
  const titles = (data.query?.search.map((s) => s.title) ?? []).filter((t) => t !== title)
  return titles.length ? fetchPagesByTitles(lang, titles, signal) : []
}

/** 曖昧さ回避ページに含まれる記事へのリンク */
export async function fetchDisambiguationLinks(lang: WikiLang, title: string, signal?: AbortSignal): Promise<string[]> {
  const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
    action: 'query',
    titles: title,
    prop: 'links',
    plnamespace: 0,
    pllimit: 'max',
  })
  const data = parseMediaWiki(pagesQuerySchema, await fetchJson(url, { signal }))
  return (data.query?.pages?.[0]?.links ?? []).map((l) => l.title)
}

/**
 * from の各記事から to の各記事へのリンクがあるかを調べる。
 * 戻り値は "from\u0000to" の集合。pltitles で絞り込むため、記事の全リンクは取得しない。
 */
export async function fetchLinkPresence(
  lang: WikiLang,
  fromTitles: string[],
  toTitles: string[],
  signal?: AbortSignal,
): Promise<Set<string>> {
  const out = new Set<string>()
  if (!fromTitles.length || !toTitles.length) return out
  for (const fromGroup of chunk(fromTitles, 50)) {
    for (const toGroup of chunk(toTitles, 50)) {
      const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
        action: 'query',
        titles: fromGroup.join('|'),
        prop: 'links',
        pltitles: toGroup.join('|'),
        pllimit: 'max',
      })
      const data = parseMediaWiki(pagesQuerySchema, await fetchJson(url, { signal }))
      for (const p of data.query?.pages ?? []) {
        for (const l of p.links ?? []) out.add(`${p.title}\u0000${l.title}`)
      }
    }
  }
  return out
}

/** 類似記事のタイトル一覧（morelike: 検索、関連度順） */
export async function fetchSimilarTitles(lang: WikiLang, title: string, limit: number, signal?: AbortSignal): Promise<string[]> {
  const url = mediaWikiUrl(ENDPOINTS.wikipedia(lang), {
    action: 'query',
    list: 'search',
    srsearch: `morelike:${title}`,
    srlimit: Math.min(50, limit),
    srprop: '',
    srnamespace: 0,
  })
  const data = parseMediaWiki(searchListSchema, await fetchJson(url, { signal }))
  return (data.query?.search.map((s) => s.title) ?? []).filter((t) => t !== title)
}

export function wikipediaPageUrl(lang: WikiLang, title: string): string {
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
}
