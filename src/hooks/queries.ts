import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import { API_CONFIG } from '../config/apiConfig'
import {
  categorize, getAllProperties, getDisambiguationCandidates, getEntityDetail, getRelatedArticles, searchArticles, verifiedImages,
} from '../services/providers/explorer'
import type { RankingTemplate } from '../config/rankingTemplates'
import { getComparison, getRanking, getWorldBankRows } from '../services/providers/compare'
import { getGraphPlaces, getPlaces } from '../services/providers/places'
import { getIncomingRelations, getOutgoingRelations } from '../services/providers/relations'
import {
  booksByOpenLibraryIds, getWorldBankCountry, searchBooks, searchPapers, searchWikidataRecords, searchWikipediaRecords,
} from '../services/providers/sources'
import { getTimeline } from '../services/providers/timeline'
import { suggestWikipedia } from '../services/wikipedia/wikipedia'
import type { CategoryId, ImageAsset, SearchResult, WikiLang } from '../types/models'

const cacheOpts = { staleTime: API_CONFIG.cacheMs, gcTime: API_CONFIG.cacheMs } as const

export function useSearchResults(lang: WikiLang, query: string) {
  return useInfiniteQuery({
    queryKey: ['search', lang, query],
    queryFn: ({ pageParam, signal }) => searchArticles(lang, query, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
    enabled: query.trim().length > 0,
    ...cacheOpts,
  })
}

export function useSuggestions(lang: WikiLang, prefix: string) {
  const q = prefix.trim()
  return useQuery({
    queryKey: ['suggest', lang, q],
    queryFn: ({ signal }) => suggestWikipedia(lang, q, signal),
    enabled: q.length >= API_CONFIG.suggestMinChars,
    retry: false,
    ...cacheOpts,
  })
}

/**
 * 検索結果・関連記事に付けるカテゴリーと画像。本体の表示を待たせないよう別に取得する。
 * 失敗しても一覧の表示は続ける（カテゴリーは「その他」、画像は代替アイコン）。
 */
export function useEnrichment(items: SearchResult[]) {
  const qids = [...new Set(items.map((r) => r.qid).filter((q): q is string => !!q))].sort()
  const files = [...new Set(items.map((r) => r.pageImage).filter((f): f is string => !!f))].sort()

  const cats = useQuery({
    queryKey: ['categories', qids],
    queryFn: ({ signal }) => categorize(qids, signal),
    enabled: qids.length > 0,
    retry: false,
    ...cacheOpts,
  })
  const imgs = useQuery({
    queryKey: ['images', files],
    queryFn: ({ signal }) => verifiedImages(files, signal),
    enabled: files.length > 0,
    retry: false,
    ...cacheOpts,
  })
  // ウィキデータの画像（P18）は分類と一緒に届くので、届いてから確認する（要件 7.2: P18 を優先）
  const p18Files = [...new Set(items.map((r) => (r.qid ? cats.data?.p18.get(r.qid) : undefined)).filter((f): f is string => !!f && !files.includes(f)))].sort()
  const imgsP18 = useQuery({
    queryKey: ['images', p18Files],
    queryFn: ({ signal }) => verifiedImages(p18Files, signal),
    enabled: p18Files.length > 0,
    retry: false,
    ...cacheOpts,
  })

  /** 判定済みのカテゴリー。判定中・判定失敗なら undefined（推測で「その他」にしない） */
  const categoryOf = (r: SearchResult): CategoryId | undefined => {
    if (!r.qid) return 'other' // ウィキデータの項目がないものは分類できない
    return cats.data?.categories.get(r.qid)
  }
  /** 画像がないときに表示するアイコンのカテゴリー（判定失敗時は汎用アイコン） */
  const iconOf = (r: SearchResult): CategoryId | undefined => categoryOf(r) ?? (cats.isError ? 'other' : undefined)
  const imageOf = (r: SearchResult): ImageAsset | undefined => {
    const p18 = r.qid ? cats.data?.p18.get(r.qid) : undefined
    const fromP18 = p18 ? imgsP18.data?.get(p18) ?? imgs.data?.get(p18) : undefined
    return fromP18 ?? (r.pageImage ? imgs.data?.get(r.pageImage) : undefined)
  }

  return {
    categoryOf,
    iconOf,
    imageOf,
    categoriesLoading: cats.isLoading,
    categoriesFailed: cats.isError,
    retryCategories: () => cats.refetch(),
  }
}

/** 1 件のカテゴリー（詳細画面用。本体の表示とは別に取得する） */
export function useEntityCategory(qid: string | undefined) {
  const q = useQuery({
    queryKey: ['categories', qid ? [qid] : []],
    queryFn: ({ signal }) => categorize([qid!], signal),
    enabled: !!qid,
    retry: false,
    ...cacheOpts,
  })
  return { category: qid ? q.data?.categories.get(qid) : undefined, loading: q.isLoading, failed: q.isError, retry: () => q.refetch() }
}

/** すべての属性（開いたときだけ取得する） */
export function useAllProperties(qid: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['all-props', qid],
    queryFn: ({ signal }) => getAllProperties(qid!, signal),
    enabled: !!qid && enabled,
    ...cacheOpts,
  })
}

/** この項目が主語の関係（出典の内容を含む） */
export function useOutgoingRelations(qid: string | undefined, lang: WikiLang) {
  return useQuery({
    queryKey: ['relations-out', qid, lang],
    queryFn: ({ signal }) => getOutgoingRelations(qid!, lang, signal),
    enabled: !!qid,
    ...cacheOpts,
  })
}

/** 他の項目からこの項目への関係（Query Service。遅い・失敗することがあるので別に取得する） */
export function useIncomingRelations(qid: string | undefined, lang: WikiLang) {
  return useQuery({
    queryKey: ['relations-in', qid, lang],
    queryFn: ({ signal }) => getIncomingRelations(qid!, lang, INCOMING_LIMIT, signal),
    enabled: !!qid,
    retry: false,
    ...cacheOpts,
  })
}

/** 年表の出来事（ウィキデータの日付）。比較のため複数の項目をまとめて取得する */
export function useTimelines(qids: string[], lang: WikiLang) {
  return useQueries({
    queries: qids.map((qid) => ({
      queryKey: ['timeline', qid, lang],
      queryFn: ({ signal }: { signal: AbortSignal }) => getTimeline(qid, lang, signal),
      ...cacheOpts,
    })),
  })
}

/** 地図の地点（この項目と、関係する場所） */
export function usePlaces(qid: string | undefined, lang: WikiLang) {
  return useQuery({
    queryKey: ['places', qid, lang],
    queryFn: ({ signal }) => getPlaces(qid!, lang, signal),
    enabled: !!qid,
    ...cacheOpts,
  })
}

/** 相関図に表示中の項目の座標（Query Service を使う） */
export function useGraphPlaces(nodes: Array<{ qid: string; title?: string; label?: string }> | undefined, lang: WikiLang) {
  const key = (nodes ?? []).map((n) => n.qid).sort()
  return useQuery({
    queryKey: ['graph-places', lang, key],
    queryFn: ({ signal }) => getGraphPlaces(nodes!, signal),
    enabled: !!nodes && nodes.length > 0,
    retry: false,
    ...cacheOpts,
  })
}

/** 比較表・グラフのデータ */
export function useComparison(qids: string[], lang: WikiLang) {
  return useQuery({
    queryKey: ['compare', lang, qids],
    queryFn: ({ signal }) => getComparison(qids, lang, signal),
    enabled: qids.length > 0,
    placeholderData: (prev) => prev,
    ...cacheOpts,
  })
}

/** 比較する国の世界銀行の指標（ウィキデータの比較とは別に取得し、届いたら行を追加する） */
export function useWorldBankRows(iso3s: Array<string | undefined> | undefined) {
  const list = iso3s ?? []
  return useQuery({
    queryKey: ['worldbank-rows', list],
    queryFn: ({ signal }) => getWorldBankRows(list, signal),
    enabled: list.some((c) => !!c),
    retry: false,
    ...cacheOpts,
  })
}

/** ランキング（テンプレート。Query Service を使う） */
export function useRanking(template: RankingTemplate | undefined, lang: WikiLang) {
  return useQuery({
    queryKey: ['ranking', template?.id, lang],
    queryFn: ({ signal }) => getRanking(template!, lang, signal),
    enabled: !!template,
    retry: false,
    ...cacheOpts,
  })
}

/** 横断検索の情報源 */
export type CrossSource = 'wikipedia' | 'wikidata' | 'openlibrary' | 'openalex'

/** 横断検索（enabled の情報源だけ検索する。論文は利用枠を共有するため開いたときだけ） */
export function useCrossSearch(source: CrossSource, q: string, lang: WikiLang, enabled: boolean) {
  const query = q.trim()
  return useQuery({
    queryKey: ['cross', source, source === 'wikipedia' || source === 'wikidata' ? lang : '', query],
    queryFn: ({ signal }) => {
      switch (source) {
        case 'wikipedia': return searchWikipediaRecords(lang, query, signal)
        case 'wikidata': return searchWikidataRecords(lang, query, signal)
        case 'openlibrary': return searchBooks(query, signal)
        case 'openalex': return searchPapers(query, signal)
      }
    },
    enabled: enabled && query.length > 0,
    retry: false,
    ...cacheOpts,
  })
}

/** 世界銀行の統計（詳細画面。ウィキデータの国コードがある場合だけ） */
export function useWorldBankCountry(iso3: string | undefined) {
  return useQuery({
    queryKey: ['worldbank-country', iso3],
    queryFn: ({ signal }) => getWorldBankCountry(iso3!, signal),
    enabled: !!iso3,
    retry: false,
    ...cacheOpts,
  })
}

/** ウィキデータに登録された Open Library ID の書籍 */
export function useOpenLibraryBooks(ids: string[]) {
  return useQuery({
    queryKey: ['openlibrary-ids', ids],
    queryFn: ({ signal }) => booksByOpenLibraryIds(ids, signal),
    enabled: ids.length > 0,
    retry: false,
    ...cacheOpts,
  })
}

/** 他の項目からの関係の取得上限（人気のある項目では非常に多くなるため） */
export const INCOMING_LIMIT = 150

export function useEntityDetail(lang: WikiLang, title: string) {
  return useQuery({
    queryKey: ['entity', lang, title],
    queryFn: ({ signal }) => getEntityDetail(lang, title, signal),
    ...cacheOpts,
  })
}

export function useRelated(lang: WikiLang, title: string | undefined) {
  return useQuery({
    queryKey: ['related', lang, title],
    queryFn: ({ signal }) => getRelatedArticles(lang, title!, signal),
    enabled: !!title,
    ...cacheOpts,
  })
}

export function useDisambiguation(lang: WikiLang, title: string | undefined) {
  return useQuery({
    queryKey: ['disambig', lang, title],
    queryFn: ({ signal }) => getDisambiguationCandidates(lang, title!, signal),
    enabled: !!title,
    ...cacheOpts,
  })
}
