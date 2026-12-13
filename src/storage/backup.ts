import { z } from 'zod'
import type { AppSettings, Favorite } from '../types/models'
import { favoriteKey, favoriteSchema, settingsSchema } from './localStore'

// お気に入り・設定の JSON バックアップ（要件 6.11・6.13・14.3）。
// ブラウザ内でファイルを作り、読み込むときは形式・版・各項目を検証する。

export const BACKUP_FILE_FORMAT = 'wiki-explorer/backup'
export const BACKUP_SCHEMA_VERSION = 1
/** 読み込むお気に入りの件数の上限 */
export const BACKUP_MAX_FAVORITES = 2000

export const BACKUP_NOTE = 'お気に入りの名前・説明は登録したときのウィキペディア（CC BY-SA 4.0）・ウィキデータ（CC0）の情報です。メモは利用者が作成した情報です。'

export interface BackupFile {
  format: typeof BACKUP_FILE_FORMAT
  schemaVersion: number
  exportedAt: string
  note: string
  settings: AppSettings
  favorites: Favorite[]
}

export function buildBackup(settings: AppSettings, favorites: Favorite[], now = new Date()): BackupFile {
  return { format: BACKUP_FILE_FORMAT, schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: now.toISOString(), note: BACKUP_NOTE, settings, favorites }
}

const fileSchema = z.object({
  format: z.literal(BACKUP_FILE_FORMAT),
  schemaVersion: z.number().int().min(1),
  settings: z.unknown().optional(),
  favorites: z.array(z.unknown()).max(BACKUP_MAX_FAVORITES).optional(),
})

/** 読み込むお気に入り 1 件の形式（保存済みデータより厳しく確かめる） */
const importFavoriteSchema = favoriteSchema.extend({
  title: z.string().trim().min(1).max(300),
  addedAt: z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s))),
})

export type BackupParseResult =
  | { ok: true; settings?: AppSettings; favorites: Favorite[]; skipped: number }
  | { ok: false; error: string }

/** バックアップのファイルを読む。正しくないお気に入りは件数を数えて除く */
export function parseBackup(text: string): BackupParseResult {
  let json: unknown
  try { json = JSON.parse(text) } catch { return { ok: false, error: 'JSON として読み込めません' } }
  const file = fileSchema.safeParse(json)
  if (!file.success) {
    const tooMany = file.error.issues.some((i) => i.path[0] === 'favorites' && i.code === 'too_big')
    return { ok: false, error: tooMany ? `お気に入りが多すぎます（${BACKUP_MAX_FAVORITES} 件まで）` : 'Wiki Explorer のバックアップファイルではありません' }
  }
  if (file.data.schemaVersion > BACKUP_SCHEMA_VERSION) return { ok: false, error: 'このサイトより新しい形式のファイルです' }

  let settings: AppSettings | undefined
  if (file.data.settings !== undefined) {
    const s = settingsSchema.safeParse(file.data.settings)
    if (s.success) settings = s.data as AppSettings
  }
  const favorites: Favorite[] = []
  let skipped = 0
  for (const raw of file.data.favorites ?? []) {
    const f = importFavoriteSchema.safeParse(raw)
    if (!f.success) { skipped++; continue }
    // key は lang と title から作り直す（ファイル内の key は信用しない）
    favorites.push({ ...(f.data as Favorite), key: favoriteKey(f.data.lang, f.data.title) })
  }
  return { ok: true, settings, favorites, skipped }
}

/**
 * 読み込んだお気に入りを今のお気に入りに加える。同じ記事は二重に登録しない（今の登録を残し、
 * 今の登録にメモがなければファイルのメモを使う）。
 */
export function mergeFavorites(current: Favorite[], incoming: Favorite[]): { list: Favorite[]; added: number; memoAdded: number } {
  const byKey = new Map(current.map((f) => [f.key, f]))
  let added = 0
  let memoAdded = 0
  const extra: Favorite[] = []
  for (const f of incoming) {
    const existing = byKey.get(f.key)
    if (existing) {
      if (!existing.memo && f.memo) { byKey.set(f.key, { ...existing, memo: f.memo }); memoAdded++ }
      continue
    }
    byKey.set(f.key, f)
    extra.push(f)
    added++
  }
  const list = [...current.map((f) => byKey.get(f.key)!), ...extra]
    .sort((a, b) => (Date.parse(b.addedAt) || 0) - (Date.parse(a.addedAt) || 0))
  return { list, added, memoAdded }
}
