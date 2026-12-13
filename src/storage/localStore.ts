import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import type { AppSettings, Favorite, SearchHistory } from '../types/models'
import { CATEGORY_DISPLAY_ORDER } from '../config/categories'

// LocalStorage に保存するデータ。読み込み時に形式を検証し、壊れていれば初期値に戻す。

const PREFIX = 'we:'
const MAX_HISTORY = 50

export const FAVORITE_MEMO_MAX = 500

export const settingsSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']).catch('system'),
  searchLang: z.enum(['ja', 'en']).catch('ja'),
  historyEnabled: z.boolean().catch(true),
})

const historySchema = z.array(z.object({
  query: z.string().max(300),
  lang: z.enum(['ja', 'en']),
  searchedAt: z.string(),
}))

export const favoriteSchema = z.object({
  key: z.string(),
  lang: z.enum(['ja', 'en']),
  title: z.string(),
  qid: z.string().regex(/^Q[1-9]\d*$/).optional().catch(undefined),
  description: z.string().max(1000).optional().catch(undefined),
  category: z.enum(CATEGORY_DISPLAY_ORDER as [string, ...string[]]).catch('other'),
  addedAt: z.string(),
  memo: z.string().max(FAVORITE_MEMO_MAX).optional().catch(undefined),
})
// 保存済みのデータを読むときの形式（以前の版で保存したものも読めるよう、項目の上限は付けない）
const favoritesSchema = z.array(favoriteSchema)

export const DEFAULT_SETTINGS: AppSettings = { theme: 'system', searchLang: 'ja', historyEnabled: true }

type Listener = () => void

/** 1 つのキーを読み書きし、変更を購読できるストア */
function createStore<T>(key: string, schema: z.ZodType<T>, initial: T) {
  const listeners = new Set<Listener>()
  let cache: T | undefined

  const read = (): T => {
    if (cache !== undefined) return cache
    try {
      const raw = localStorage.getItem(PREFIX + key)
      const parsed = raw ? schema.safeParse(JSON.parse(raw)) : undefined
      cache = parsed?.success ? parsed.data : initial
    } catch {
      cache = initial
    }
    return cache
  }

  const write = (value: T): { ok: boolean } => {
    cache = value
    let ok = true
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      // 保存容量不足・プライベートモードなど。画面上の状態は維持する
      ok = false
    }
    listeners.forEach((l) => l())
    return { ok }
  }

  const subscribe = (l: Listener) => {
    listeners.add(l)
    const onStorage = (e: StorageEvent) => {
      if (e.key === PREFIX + key) { cache = undefined; l() }
    }
    window.addEventListener('storage', onStorage)
    return () => { listeners.delete(l); window.removeEventListener('storage', onStorage) }
  }

  const reset = () => {
    cache = undefined
    try { localStorage.removeItem(PREFIX + key) } catch { /* 無視 */ }
    listeners.forEach((l) => l())
  }

  return { read, write, subscribe, reset }
}

export const settingsStore = createStore<AppSettings>('settings', settingsSchema as z.ZodType<AppSettings>, DEFAULT_SETTINGS)
export const historyStore = createStore<SearchHistory[]>('history', historySchema, [])
export const favoritesStore = createStore<Favorite[]>('favorites', favoritesSchema as z.ZodType<Favorite[]>, [])

/** 比較する対象（最大 COMPARE_MAX 件、QID と表示名） */
export interface CompareEntry { qid: string; label: string }
export const COMPARE_MAX = 5
const compareSchema = z.array(z.object({ qid: z.string().regex(/^Q[1-9]\d*$/), label: z.string() })).max(COMPARE_MAX)
export const compareStore = createStore<CompareEntry[]>('compare', compareSchema, [])

/** 比較に追加・解除する。上限に達していたら追加しない */
export function toggleCompare(entry: CompareEntry): { added: boolean; full: boolean; ok: boolean } {
  const list = compareStore.read()
  if (list.some((x) => x.qid === entry.qid)) return { added: false, full: false, ...compareStore.write(list.filter((x) => x.qid !== entry.qid)) }
  if (list.length >= COMPARE_MAX) return { added: false, full: true, ok: true }
  return { added: true, full: false, ...compareStore.write([...list, entry]) }
}

export function useStore<T>(store: { read: () => T; subscribe: (l: Listener) => () => void }): T {
  return useSyncExternalStore(store.subscribe, store.read, store.read)
}

// ---- 操作 ----

export function updateSettings(patch: Partial<AppSettings>) {
  return settingsStore.write({ ...settingsStore.read(), ...patch })
}

export function addHistory(query: string, lang: SearchHistory['lang']) {
  if (!settingsStore.read().historyEnabled) return
  const q = query.trim()
  if (!q) return
  const rest = historyStore.read().filter((h) => !(h.query === q && h.lang === lang))
  historyStore.write([{ query: q, lang, searchedAt: new Date().toISOString() }, ...rest].slice(0, MAX_HISTORY))
}

export function removeHistory(item: SearchHistory) {
  historyStore.write(historyStore.read().filter((h) => !(h.query === item.query && h.lang === item.lang && h.searchedAt === item.searchedAt)))
}

export const favoriteKey = (lang: string, title: string) => `${lang}:${title}`

export function toggleFavorite(f: Omit<Favorite, 'key' | 'addedAt'>): { added: boolean; ok: boolean } {
  const key = favoriteKey(f.lang, f.title)
  const list = favoritesStore.read()
  if (list.some((x) => x.key === key)) {
    return { added: false, ...favoritesStore.write(list.filter((x) => x.key !== key)) }
  }
  return { added: true, ...favoritesStore.write([{ ...f, key, addedAt: new Date().toISOString() }, ...list]) }
}

/** お気に入りのメモを変更する（空にすると削除） */
export function updateFavoriteMemo(key: string, memo: string) {
  const m = memo.slice(0, FAVORITE_MEMO_MAX)
  return favoritesStore.write(favoritesStore.read().map((x) => (x.key === key ? { ...x, memo: m.trim() ? m : undefined } : x)))
}

export function removeFavorite(key: string) {
  favoritesStore.write(favoritesStore.read().filter((x) => x.key !== key))
}

/** このサイトがブラウザに保存したデータをすべて削除する */
export function clearAllData() {
  settingsStore.reset()
  historyStore.reset()
  favoritesStore.reset()
  compareStore.reset()
}
