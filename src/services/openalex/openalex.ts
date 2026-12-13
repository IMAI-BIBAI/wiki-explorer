import { z } from 'zod'
import { openAlexRecord, type SourceSearchResult } from '../../adapters/sourceRecords'
import { SOURCE_ENDPOINTS } from '../../config/sources'
import { fetchJson } from '../http/httpClient'

// OpenAlex Works API（キーなしで利用。データは CC0）。
// キーなしの利用枠は同じ回線（IP アドレス）の利用者で共有されるため、論文の一覧を開いたときだけ 1 回検索する。
// API キーはサイトに埋め込まない（秘密 API キーを使わない制約）。

export const PAPER_LIMIT = 20
const SELECT = 'id,display_name,publication_year,authorships,doi,primary_location,cited_by_count,type'

const nullableStr = z.string().nullable().optional()
const worksSchema = z.object({
  meta: z.object({ count: z.number().optional() }).optional(),
  results: z.array(z.object({
    id: z.string(),
    display_name: nullableStr,
    publication_year: z.number().nullable().optional(),
    cited_by_count: z.number().nullable().optional(),
    type: nullableStr,
    doi: nullableStr,
    authorships: z.array(z.object({ author: z.object({ display_name: nullableStr }).nullable().optional() })).nullable().optional(),
    primary_location: z.object({ source: z.object({ display_name: nullableStr }).nullable().optional() }).nullable().optional(),
  })),
})

export async function searchPapers(q: string, signal?: AbortSignal): Promise<SourceSearchResult> {
  const u = new URL(`${SOURCE_ENDPOINTS.openAlex}/works`)
  u.searchParams.set('search', q.trim())
  u.searchParams.set('per-page', String(PAPER_LIMIT))
  u.searchParams.set('select', SELECT)
  // 利用制限（429）のときは待たずに知らせる（共有の利用枠を使い切らないため再試行しない）
  const data = worksSchema.parse(await fetchJson(u.toString(), { signal, retries: 0 }))
  return {
    source: 'openalex',
    records: data.results.map(openAlexRecord).filter((r) => !!r),
    total: data.meta?.count,
    fetchedAt: new Date().toISOString(),
  }
}

export const openAlexSearchUrl = (q: string) => `https://openalex.org/works?search=${encodeURIComponent(q)}`
