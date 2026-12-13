import { knowledgeMapSchema, sanitizeMap, type KnowledgeMap } from '../features/knowledge-map/model'
import { getDb, storageErrorName } from './db'

// 知識マップの保存先（IndexedDB。要件 14.2）。ブラウザ内にだけ保存し、外部へは送らない。
// 読み出し時にも形式を検証し、壊れたデータは一覧から除く。

export class MapStorageError extends Error {}

function toStorageError(e: unknown): MapStorageError {
  const name = storageErrorName(e)
  if (name === 'QuotaExceededError') return new MapStorageError('保存容量が不足しています。不要なマップを削除してください')
  if (name === 'MissingAPIError' || name === 'InvalidStateError' || name === 'OpenFailedError') {
    return new MapStorageError('このブラウザでは保存できません（プライベートモードなど）')
  }
  return new MapStorageError('保存・読み込みに失敗しました')
}

export interface MapSummary { id: string; title: string; nodeCount: number; edgeCount: number; updatedAt: string }

export async function listMaps(): Promise<MapSummary[]> {
  try {
    const all = await getDb().maps.orderBy('updatedAt').reverse().toArray()
    return all.flatMap((m) => {
      const p = knowledgeMapSchema.safeParse(m)
      return p.success ? [{ id: p.data.id, title: p.data.title, nodeCount: p.data.nodes.length, edgeCount: p.data.edges.length, updatedAt: p.data.updatedAt }] : []
    })
  } catch (e) { throw toStorageError(e) }
}

export async function getMap(id: string): Promise<KnowledgeMap | undefined> {
  try {
    const m = await getDb().maps.get(id)
    if (!m) return undefined
    const p = knowledgeMapSchema.safeParse(m)
    return p.success ? sanitizeMap(p.data) : undefined
  } catch (e) { throw toStorageError(e) }
}

export async function saveMap(m: KnowledgeMap): Promise<void> {
  const p = knowledgeMapSchema.safeParse(m)
  if (!p.success) throw new MapStorageError('マップの内容が正しくないため保存できません')
  try { await getDb().maps.put(p.data) } catch (e) { throw toStorageError(e) }
}

export async function deleteMap(id: string): Promise<void> {
  try { await getDb().maps.delete(id) } catch (e) { throw toStorageError(e) }
}

/** すべてのマップを取得する（バックアップ用） */
export async function allMaps(): Promise<KnowledgeMap[]> {
  try {
    const all = await getDb().maps.toArray()
    return all.flatMap((m) => { const p = knowledgeMapSchema.safeParse(m); return p.success ? [sanitizeMap(p.data)] : [] })
  } catch (e) { throw toStorageError(e) }
}

/** すべてのマップを削除する（設定の「すべて削除」） */
export async function clearMaps(): Promise<void> {
  try { await getDb().maps.clear() } catch (e) { throw toStorageError(e) }
}
