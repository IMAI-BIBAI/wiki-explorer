import { z } from 'zod'
import { openLibraryKind, isOpenLibraryId } from '../../adapters/externalIds'
import { openLibraryRecord, type SourceSearchResult } from '../../adapters/sourceRecords'
import { SOURCE_ENDPOINTS } from '../../config/sources'
import { fetchJson } from '../http/httpClient'

// Open Library Search API（キー不要・CORS 対応）。
// 利用条件：1 秒に 1 回まで（httpClient の宛先ごとの間隔で守る）、大量取得はしない、結果はキャッシュする。
// 表紙画像はライセンスが明示されていないため使わない。

const FIELDS = 'key,title,author_name,author_key,first_publish_year,edition_count'
export const BOOK_LIMIT = 20

const searchSchema = z.object({
  numFound: z.number().optional(),
  docs: z.array(z.object({
    key: z.string(),
    title: z.string().optional(),
    author_name: z.array(z.string()).optional(),
    author_key: z.array(z.string()).optional(),
    first_publish_year: z.number().optional(),
    edition_count: z.number().optional(),
  })),
})

async function search(params: Record<string, string>, signal?: AbortSignal): Promise<SourceSearchResult> {
  const u = new URL(`${SOURCE_ENDPOINTS.openLibrary}/search.json`)
  for (const [k, v] of Object.entries({ ...params, fields: FIELDS, limit: String(BOOK_LIMIT) })) u.searchParams.set(k, v)
  const data = searchSchema.parse(await fetchJson(u.toString(), { signal }))
  return {
    source: 'openlibrary',
    records: data.docs.map(openLibraryRecord).filter((r) => !!r),
    total: data.numFound,
    fetchedAt: new Date().toISOString(),
  }
}

/** 言葉で書籍を探す（検索結果であり、対象との確かな対応ではない） */
export function searchBooks(q: string, signal?: AbortSignal): Promise<SourceSearchResult> {
  return search({ q: q.trim() }, signal)
}

/** 1 回の検索でまとめる ID の上限 */
export const MAX_OL_IDS = 5

/** Open Library ID を検索条件にする（著者はその作品、作品はその作品、版はその版の作品） */
export function openLibraryIdQuery(ids: string[]): string {
  return ids.filter(isOpenLibraryId).slice(0, MAX_OL_IDS).map((id) => {
    switch (openLibraryKind(id)) {
      case 'author': return `author_key:${id}`
      case 'work': return `key:/works/${id}`
      case 'edition': return `edition_key:${id}`
    }
  }).join(' OR ')
}

/**
 * ウィキデータに登録された Open Library ID（P648）の書籍を、版の数が多い順に 1 回の検索で取得する。
 * 同じ人物に複数の著者 ID が登録されていることがあるため、すべての ID をまとめて検索する。
 */
export function booksByOpenLibraryIds(ids: string[], signal?: AbortSignal): Promise<SourceSearchResult> {
  const q = openLibraryIdQuery(ids)
  if (!q) throw new Error('有効な Open Library ID がありません')
  return search({ q, sort: 'editions' }, signal)
}

export const openLibraryIdUrl = (id: string) => {
  const kind = openLibraryKind(id)
  return `https://openlibrary.org/${kind === 'author' ? 'authors' : kind === 'work' ? 'works' : 'books'}/${id}`
}
export const openLibrarySearchUrl = (q: string) => `https://openlibrary.org/search?q=${encodeURIComponent(q)}`
