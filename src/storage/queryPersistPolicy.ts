// 取得データの一時保存（IndexedDB）に何を残すかの決まり。
// 一部の取得に失敗した結果を 24 時間残すと、再読み込みしても回復しなくなるため保存しない。

/** 保存しない種類（入力のたびに増える検索候補） */
const SKIP_KEYS = new Set(['suggest'])

/** 保存する件数の上限（新しいものから） */
export const PERSIST_MAX_QUERIES = 200

/** 一部の取得に失敗したことを示す値を含むか（ページ単位の結果も調べる） */
export function hasPartialFailure(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  if (Array.isArray(d.warnings) && d.warnings.length > 0) return true
  if (Array.isArray(d.failed) ? d.failed.length > 0 : d.failed === true) return true
  if (d.coordinatesFailed === true || d.categoryFailed === true || d.categoriesFailed === true) return true
  // useInfiniteQuery の結果（{ pages: [...] }）
  if (Array.isArray(d.pages)) return d.pages.some(hasPartialFailure)
  return false
}

export interface PersistCandidate {
  queryKey: readonly unknown[]
  state: { status: string; data?: unknown }
}

/** この取得結果を保存するか */
export function shouldPersistQuery(q: PersistCandidate): boolean {
  if (q.state.status !== 'success' || q.state.data === undefined) return false
  if (SKIP_KEYS.has(String(q.queryKey[0]))) return false
  return !hasPartialFailure(q.state.data)
}

/** 保存する件数を上限までに減らす（更新の新しいものを残す） */
export function trimQueries<T extends { state: { dataUpdatedAt?: number } }>(queries: T[], max = PERSIST_MAX_QUERIES): T[] {
  if (queries.length <= max) return queries
  return [...queries].sort((a, b) => (b.state.dataUpdatedAt ?? 0) - (a.state.dataUpdatedAt ?? 0)).slice(0, max)
}
