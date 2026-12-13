import Dexie, { type Table } from 'dexie'
import type { KnowledgeMap } from '../features/knowledge-map/model'

// このサイトの IndexedDB（要件 14.2）。ブラウザ内にだけ保存し、外部へは送らない。
// Dexie は大きいので、このファイルは必要になったときに動的 import で読み込む。

/** 取得データの一時保存（TanStack Query のキャッシュを 1 件の記録として保存する） */
export interface QueryCacheRecord { key: string; savedAt: number; client: unknown }

class WikiExplorerDb extends Dexie {
  maps!: Table<KnowledgeMap, string>
  queryCache!: Table<QueryCacheRecord, string>
  constructor() {
    super('wiki-explorer')
    this.version(1).stores({ maps: 'id, updatedAt' })
    // 第 7 段階 7-2：取得データの一時保存を追加
    this.version(2).stores({ maps: 'id, updatedAt', queryCache: 'key' })
  }
}

let db: WikiExplorerDb | undefined
export const getDb = () => (db ??= new WikiExplorerDb())

/** Dexie・IndexedDB の例外の名前を取り出す */
export function storageErrorName(e: unknown): string | undefined {
  return (e as { inner?: { name?: string } })?.inner?.name ?? (e as { name?: string })?.name
}
