// 複数の情報源をまとめる層（第6段階）。各情報源の取得は services/<api>/、形式の変換は adapters/。

import { recordKey, type SourceSearchResult } from '../../adapters/sourceRecords'
import { latestValue, seriesOf, WB_INDICATORS, type WorldBankIndicator } from '../../adapters/worldbank'
import type { QuantityValue, SeriesPoint } from '../../adapters/compare'
import type { WikiLang } from '../../types/models'
import { searchEntities, wikidataUrl } from '../wikidata/wikidata'
import { wikipediaPageUrl } from '../wikipedia/wikipedia'
import { fetchCountryIndicators, isIso3 } from '../worldbank/worldbank'
import { searchArticles } from './explorer'

export { searchBooks, booksByOpenLibraryIds } from '../openlibrary/openlibrary'
export { searchPapers } from '../openalex/openalex'

export async function searchWikipediaRecords(lang: WikiLang, q: string, signal?: AbortSignal): Promise<SourceSearchResult> {
  const page = await searchArticles(lang, q, 0, signal)
  return {
    source: 'wikipedia',
    total: page.totalHits,
    fetchedAt: new Date().toISOString(),
    records: page.results.map((r) => ({
      source: 'wikipedia',
      id: `${lang}:${r.title}`,
      key: recordKey('wikipedia', `${lang}:${r.title}`, r.qid),
      qid: r.qid,
      title: r.title,
      description: r.description ?? r.extract?.slice(0, 120),
      meta: [lang === 'ja' ? '日本語版' : '英語版'],
      url: wikipediaPageUrl(lang, r.title),
      article: { lang, title: r.title },
    })),
  }
}

export async function searchWikidataRecords(lang: WikiLang, q: string, signal?: AbortSignal): Promise<SourceSearchResult> {
  const items = await searchEntities(q, lang, signal)
  return {
    source: 'wikidata',
    fetchedAt: new Date().toISOString(),
    records: items.map((it) => ({
      source: 'wikidata',
      id: it.qid,
      key: it.qid,
      qid: it.qid,
      title: it.label ?? it.qid,
      description: it.description,
      meta: [it.qid],
      url: wikidataUrl(it.qid),
    })),
  }
}

export interface WorldBankStat {
  indicator: WorldBankIndicator
  /** 最新の値（値がなければ undefined＝未取得） */
  latest?: QuantityValue
  series: SeriesPoint[]
}

export interface WorldBankCountryStats {
  iso3: string
  stats: WorldBankStat[]
  lastUpdated?: string
  fetchedAt: string
}

/** 1 か国の世界銀行の指標（詳細画面用。全指標を 1 回で取得する） */
export async function getWorldBankCountry(iso3: string, signal?: AbortSignal): Promise<WorldBankCountryStats> {
  if (!isIso3(iso3)) throw new Error(`不正な国コード: ${iso3}`)
  const d = await fetchCountryIndicators(iso3, WB_INDICATORS.map((i) => i.id), signal)
  return {
    iso3,
    stats: WB_INDICATORS.map((ind) => {
      const obs = d.byIndicator.get(ind.id)
      return { indicator: ind, latest: latestValue(ind, obs), series: seriesOf(ind, obs).points }
    }),
    lastUpdated: d.lastUpdated,
    fetchedAt: new Date().toISOString(),
  }
}
