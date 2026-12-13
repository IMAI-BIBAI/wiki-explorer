import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client'
import { trimQueries } from './queryPersistPolicy'

// 取得データの一時保存（IndexedDB）。要件 14.2「APIキャッシュ」。
// Dexie は保存・復元のときに動的 import する（最初の画面の読み込み量を増やさないため）。
// 保存できない環境（プライベートモードなど）では何もせず、メモリ上のキャッシュだけで動く。

const RECORD_KEY = 'tanstack-query'
/** 保存の間隔（取得のたびに書き込まないようにまとめる） */
const SAVE_DELAY_MS = 1000
/** 復元に時間がかかる場合は待たずに表示を始める */
const RESTORE_TIMEOUT_MS = 1500

const loadDb = () => import('./db').then((m) => m.getDb())

let timer: ReturnType<typeof setTimeout> | undefined
let pending: PersistedClient | undefined

async function write(client: PersistedClient) {
  try {
    const queries = trimQueries(client.clientState.queries)
    await (await loadDb()).queryCache.put({
      key: RECORD_KEY, savedAt: Date.now(),
      client: { ...client, clientState: { ...client.clientState, queries, mutations: [] } },
    })
  } catch {
    // 容量不足・保存できない環境など。一時保存なので画面には出さない
  }
}

export const idbPersister: Persister = {
  persistClient(client) {
    pending = client
    if (timer) return
    timer = setTimeout(() => {
      timer = undefined
      const c = pending
      pending = undefined
      if (c) void write(c)
    }, SAVE_DELAY_MS)
  },
  async restoreClient() {
    const read = loadDb().then((db) => db.queryCache.get(RECORD_KEY)).then((r) => r?.client as PersistedClient | undefined).catch(() => undefined)
    const timeout = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), RESTORE_TIMEOUT_MS))
    return Promise.race([read, timeout])
  },
  async removeClient() {
    if (timer) { clearTimeout(timer); timer = undefined }
    pending = undefined
    try { await (await loadDb()).queryCache.delete(RECORD_KEY) } catch { /* 無視 */ }
  },
}

/** 一時保存を削除する（設定の「すべて削除」） */
export async function clearPersistedQueries(): Promise<void> {
  await idbPersister.removeClient()
}
