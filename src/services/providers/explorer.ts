// 複数の API を組み合わせて、画面に渡す共通形式（types/models）を作る層。
// 画面はこのファイルの関数だけを使い、個別 API の形式には依存しない。

import { classifyCategory } from '../../adapters/category'
import { extractExternalIds } from '../../adapters/externalIds'
import {
  applyLabels, extractAllProperties, extractBasicProperties, extractImageFile, extractReading, type AllProperties,
} from '../../adapters/wikidataProperties'
import { ALL_RELATION_PIDS } from '../../config/relations'
import type { CategoryId, Entity, ImageAsset, SearchResult, SourceReference, WikiLang } from '../../types/models'
import { checkCommonsImages, normalizeFileName } from '../commons/commons'
import { fetchClassHierarchy, fetchEntity, fetchLabels, wikidataUrl } from '../wikidata/wikidata'
import type { RawPage } from '../wikipedia/schemas'
import { parseArticleText } from '../../utils/extract'
import {
  fetchDisambiguationLinks, fetchPageDetail, fetchRelatedPages, searchWikipedia, wikipediaPageUrl,
} from '../wikipedia/wikipedia'

export const WIKIPEDIA_TEXT_LICENSE = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ja' }

export function toSearchResult(page: RawPage, lang: WikiLang): SearchResult {
  const qid = page.pageprops?.wikibase_item
  return {
    id: qid ?? `wikipedia-${lang}:${page.title}`,
    lang,
    title: page.title,
    qid,
    description: page.description,
    extract: page.extract?.trim() || undefined,
    pageImage: page.pageimage ? normalizeFileName(page.pageimage) : undefined,
    isDisambiguation: page.pageprops?.disambiguation !== undefined,
    source: lang === 'ja' ? 'wikipedia-ja' : 'wikipedia-en',
  }
}

export interface SearchPage {
  results: SearchResult[]
  totalHits?: number
  suggestion?: string
  nextOffset?: number
  fetchedAt: string
}

export async function searchArticles(lang: WikiLang, query: string, offset: number, signal?: AbortSignal): Promise<SearchPage> {
  const r = await searchWikipedia(lang, query, offset, signal)
  return {
    results: r.pages.map((p) => toSearchResult(p, lang)),
    totalHits: r.totalHits,
    suggestion: r.suggestion,
    nextOffset: r.nextOffset,
    fetchedAt: new Date().toISOString(),
  }
}

export interface Classification {
  categories: Map<string, CategoryId>
  /** QID → Wikidata の画像（P18）のファイル名（ライセンス確認前） */
  p18: Map<string, string>
}

/** QID の一覧 → カテゴリーと P18 画像のファイル名 */
export async function categorize(qids: string[], signal?: AbortSignal): Promise<Classification> {
  const info = await fetchClassHierarchy(qids, signal)
  return {
    categories: new Map(qids.map((q) => [q, classifyCategory(info.levels.get(q))])),
    p18: info.images,
  }
}

/** ファイル名の一覧 → ライセンス確認済みの画像（不採用のものは含まない） */
export async function verifiedImages(fileNames: string[], signal?: AbortSignal): Promise<Map<string, ImageAsset>> {
  const checks = await checkCommonsImages(fileNames, signal)
  const out = new Map<string, ImageAsset>()
  for (const [name, c] of checks) if (c.ok) out.set(name, c.asset)
  return out
}

export interface EntityDetail {
  entity: Entity
  /** Wikipedia の記事カテゴリー（関連キーワードとして表示） */
  keywords: string[]
  /** 省略した値の件数 */
  omitted: Record<string, number>
  /** 画像を採用しなかった理由（画像候補があった場合） */
  imageRejectedReason?: string
  /** 一部の取得に失敗した場合の注記 */
  warnings: string[]
}

/**
 * 詳細情報を取得する。記事がなければ null（TanStack Query は undefined を返せないため）。
 * カテゴリー判定（SPARQL）は応答が遅いことがあるため、ここでは行わず画面側で別に取得する。
 */
export async function getEntityDetail(lang: WikiLang, title: string, signal?: AbortSignal): Promise<EntityDetail | null> {
  const page = await fetchPageDetail(lang, title, signal)
  if (!page) return null
  const fetchedAt = new Date().toISOString()
  const qid = page.pageprops?.wikibase_item
  const warnings: string[] = []

  const raw = qid ? await fetchEntity(qid, signal).catch(() => { warnings.push('Wikidata の取得に失敗しました'); return undefined }) : undefined

  const extracted = raw ? extractBasicProperties(raw) : { properties: [], referencedQids: [], omitted: {} }
  const p18 = raw ? extractImageFile(raw) : undefined
  const pageImage = page.pageimage ? normalizeFileName(page.pageimage) : undefined
  const candidates = [p18, pageImage].filter((x): x is string => !!x).map(normalizeFileName)

  const [labels, images] = await Promise.all([
    extracted.referencedQids.length
      ? fetchLabels(extracted.referencedQids, signal).catch(() => { warnings.push('項目名の一部を取得できませんでした'); return new Map<string, string>() })
      : Promise.resolve(new Map<string, string>()),
    candidates.length
      ? checkCommonsImages(candidates, signal).catch(() => { warnings.push('画像情報を取得できませんでした'); return undefined })
      : Promise.resolve(undefined),
  ])

  // 画像の優先順位: P18 → Wikipedia の代表画像（要件 7.2）
  let image: ImageAsset | undefined
  let imageRejectedReason: string | undefined
  for (const name of candidates) {
    const c = images?.get(name)
    if (c?.ok) { image = c.asset; break }
    if (c && !c.ok && !imageRejectedReason) imageRejectedReason = c.reason
  }
  if (image) imageRejectedReason = undefined

  const isDisambiguation = page.pageprops?.disambiguation !== undefined
  const article = parseArticleText(page.extract)
  const wikipediaUrl = page.fullurl ?? wikipediaPageUrl(lang, page.title)
  const sources: SourceReference[] = [{
    source: lang === 'ja' ? 'wikipedia-ja' : 'wikipedia-en',
    url: wikipediaUrl,
    label: `${lang === 'ja' ? '日本語版' : '英語版'}ウィキペディア「${page.title}」`,
    license: WIKIPEDIA_TEXT_LICENSE.name,
    licenseUrl: WIKIPEDIA_TEXT_LICENSE.url,
    fetchedAt,
  }]
  if (qid && raw) {
    sources.push({ source: 'wikidata', url: wikidataUrl(qid), label: `ウィキデータ ${qid}`, license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ja', fetchedAt })
  }

  const entity: Entity = {
    id: qid ?? `wikipedia-${lang}:${page.title}`,
    lang,
    title: page.title,
    qid,
    description: page.description ?? raw?.descriptions?.[lang]?.value,
    extract: article.intro.join('\n') || undefined,
    article,
    reading: raw ? extractReading(raw) : undefined,
    otherLangTitle: page.langlinks?.[0]?.title,
    // ウィキデータの項目がなければ判定できないので「その他」。項目がある場合は画面側で判定する
    category: qid ? undefined : 'other',
    image,
    properties: applyLabels(extracted.properties, labels),
    wikipediaUrl,
    wikidataUrl: qid ? wikidataUrl(qid) : undefined,
    isDisambiguation,
    sources,
    externalIds: raw ? extractExternalIds(raw) : undefined,
    fetchedAt,
  }
  const keywords = (page.categories ?? []).map((c) => c.title.replace(/^(Category|カテゴリ):/, ''))
  return { entity, keywords, omitted: extracted.omitted, imageRejectedReason, warnings }
}

/** すべての属性（詳細属性表示）。関係として別に表示するプロパティは除く */
export async function getAllProperties(qid: string, signal?: AbortSignal): Promise<AllProperties | null> {
  const raw = await fetchEntity(qid, signal)
  if (!raw) return null
  const all = extractAllProperties(raw, new Set(ALL_RELATION_PIDS))
  const ids = [...all.groups.map((g) => g.pid), ...all.referencedQids]
  const labels = ids.length ? await fetchLabels(ids, signal).catch(() => new Map<string, string>()) : new Map<string, string>()
  return {
    ...all,
    groups: all.groups.map((g) => ({ ...g, label: labels.get(g.pid), values: applyLabels(g.values, labels) })),
  }
}

export async function getRelatedArticles(lang: WikiLang, title: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const pages = await fetchRelatedPages(lang, title, signal)
  return pages.map((p) => toSearchResult(p, lang))
}

export async function getDisambiguationCandidates(lang: WikiLang, title: string, signal?: AbortSignal): Promise<string[]> {
  return fetchDisambiguationLinks(lang, title, signal)
}
