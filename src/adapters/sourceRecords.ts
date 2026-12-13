import type { SourceId } from '../config/sources'
import { stripHtml, safeExternalUrl } from '../utils/sanitize'

// 情報源ごとの検索結果を共通の形式にする（要件 9章：QID があれば QID、なければ「情報源:固有ID」で識別）。

export interface SourceRecord {
  source: SourceId
  /** 情報源の中での固有 ID */
  id: string
  /** 共通の識別子（QID があれば QID、なければ「情報源:固有ID」） */
  key: string
  qid?: string
  title: string
  description?: string
  /** 補足（著者・年・件数など。値があるものだけ） */
  meta: string[]
  /** 情報源のページ（外部リンク） */
  url?: string
  /** このサイトの詳細画面で開ける記事（ウィキペディアの記事がある場合） */
  article?: { lang: 'ja' | 'en'; title: string }
}

export interface SourceSearchResult {
  source: SourceId
  records: SourceRecord[]
  /** 情報源が返した総件数（返さない場合は undefined） */
  total?: number
  fetchedAt: string
}

export const recordKey = (source: SourceId, id: string, qid?: string) => qid ?? `${source}:${id}`

// ---- Open Library（search.json の docs） ----

export interface OpenLibraryDoc {
  key: string
  title?: string
  author_name?: string[]
  author_key?: string[]
  first_publish_year?: number
  edition_count?: number
}

const OL_WORK_KEY = /^\/works\/(OL[1-9]\d*W)$/

export function openLibraryRecord(doc: OpenLibraryDoc): SourceRecord | undefined {
  const id = doc.key.match(OL_WORK_KEY)?.[1]
  const title = stripHtml(doc.title)
  if (!id || !title) return undefined
  const meta: string[] = []
  const authors = (doc.author_name ?? []).map((a) => stripHtml(a)).filter((a): a is string => !!a)
  if (authors.length) meta.push(`著者：${authors.slice(0, 3).join('、')}${authors.length > 3 ? ` ほか${authors.length - 3}名` : ''}`)
  if (Number.isInteger(doc.first_publish_year)) meta.push(`初版：${doc.first_publish_year}年`)
  if (Number.isInteger(doc.edition_count)) meta.push(`版の数：${doc.edition_count!.toLocaleString('ja-JP')}`)
  return { source: 'openlibrary', id, key: recordKey('openlibrary', id), title, meta, url: `https://openlibrary.org/works/${id}` }
}

// ---- OpenAlex（works の results） ----

export interface OpenAlexWork {
  id: string
  display_name?: string | null
  publication_year?: number | null
  cited_by_count?: number | null
  type?: string | null
  doi?: string | null
  authorships?: Array<{ author?: { display_name?: string | null } | null }> | null
  primary_location?: { source?: { display_name?: string | null } | null } | null
}

const OA_ID = /^https:\/\/openalex\.org\/(W[1-9]\d*)$/

const OA_TYPE: Record<string, string> = {
  article: '論文', 'book-chapter': '書籍の章', book: '書籍', dissertation: '学位論文', preprint: 'プレプリント',
  review: 'レビュー', dataset: 'データセット', 'reference-entry': '事典項目', report: '報告書',
}

export function openAlexRecord(w: OpenAlexWork): SourceRecord | undefined {
  const id = w.id.match(OA_ID)?.[1]
  const title = stripHtml(w.display_name ?? undefined)
  if (!id || !title) return undefined
  const meta: string[] = []
  const authors = (w.authorships ?? []).map((a) => stripHtml(a.author?.display_name ?? undefined)).filter((a): a is string => !!a)
  if (authors.length) meta.push(`著者：${authors.slice(0, 3).join('、')}${authors.length > 3 ? ` ほか${authors.length - 3}名` : ''}`)
  if (Number.isInteger(w.publication_year)) meta.push(`${w.publication_year}年`)
  const venue = stripHtml(w.primary_location?.source?.display_name ?? undefined)
  if (venue) meta.push(venue)
  if (w.type) meta.push(OA_TYPE[w.type] ?? w.type)
  // 被引用数は 0 も登録された値なのでそのまま表示する（未登録の null は表示しない）
  if (Number.isInteger(w.cited_by_count)) meta.push(`被引用数：${w.cited_by_count!.toLocaleString('ja-JP')}`)
  const url = safeExternalUrl(w.doi ?? undefined) ?? `https://openalex.org/${id}`
  return { source: 'openalex', id, key: recordKey('openalex', id), title, meta, url }
}
