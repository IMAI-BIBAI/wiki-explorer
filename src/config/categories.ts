import { z } from 'zod'
import raw from './categories.json'
import type { CategoryId } from '../types/models'

const CATEGORY_IDS = [
  'person', 'organization', 'country', 'place', 'history', 'politics', 'science', 'medicine',
  'nature', 'space', 'art', 'music', 'film', 'anime', 'game', 'book', 'sports',
  'architecture', 'religion', 'other',
] as const satisfies readonly CategoryId[]

const categorySchema = z.object({
  id: z.enum(CATEGORY_IDS),
  label: z.string(),
  icon: z.string(),
  color: z.string(),
  classes: z.array(z.string().regex(/^Q\d+$/)),
  examples: z.array(z.string()),
})

const fileSchema = z.object({
  schemaVersion: z.literal(1),
  overrides: z.record(z.string().regex(/^Q\d+$/), z.enum(CATEGORY_IDS)).default({}),
  categories: z.array(categorySchema),
})

export type CategoryDef = z.infer<typeof categorySchema>

/** 判定順（categories.json の並び順） */
const parsedFile = fileSchema.parse(raw)
export const CATEGORIES: CategoryDef[] = parsedFile.categories

/** 直接の分類（P31）による例外（例: 氏族は上位階層では「組織」になるが「歴史」に分類する） */
export const CATEGORY_OVERRIDES: Record<string, CategoryId> = parsedFile.overrides

const byId = new Map(CATEGORIES.map((c) => [c.id, c]))

export function getCategory(id: CategoryId): CategoryDef {
  return byId.get(id) ?? byId.get('other')!
}

/** 表示順（要件 5 章の番号順） */
export const CATEGORY_DISPLAY_ORDER: CategoryId[] = [
  'person', 'organization', 'country', 'place', 'history', 'politics', 'science', 'medicine',
  'nature', 'space', 'art', 'music', 'film', 'anime', 'game', 'book', 'sports',
  'architecture', 'religion', 'other',
]

/**
 * カテゴリーの色。Tailwind はクラス名を静的に検出するため、文字列を組み立てずに列挙する。
 * chip: バッジ, icon: アイコン背景, dot: 小さな点
 */
export const CATEGORY_COLORS: Record<string, { chip: string; icon: string; dot: string }> = {
  blue:    { chip: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200', icon: 'bg-blue-600 text-white', dot: 'bg-blue-500' },
  purple:  { chip: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-200', icon: 'bg-purple-600 text-white', dot: 'bg-purple-500' },
  emerald: { chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200', icon: 'bg-emerald-600 text-white', dot: 'bg-emerald-500' },
  green:   { chip: 'bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200', icon: 'bg-green-600 text-white', dot: 'bg-green-500' },
  orange:  { chip: 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-200', icon: 'bg-orange-500 text-white', dot: 'bg-orange-500' },
  slate:   { chip: 'bg-slate-200 text-slate-800 dark:bg-slate-500/25 dark:text-slate-200', icon: 'bg-slate-600 text-white', dot: 'bg-slate-500' },
  cyan:    { chip: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200', icon: 'bg-cyan-600 text-white', dot: 'bg-cyan-500' },
  rose:    { chip: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200', icon: 'bg-rose-600 text-white', dot: 'bg-rose-500' },
  lime:    { chip: 'bg-lime-100 text-lime-800 dark:bg-lime-500/20 dark:text-lime-200', icon: 'bg-lime-600 text-white', dot: 'bg-lime-500' },
  indigo:  { chip: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200', icon: 'bg-indigo-600 text-white', dot: 'bg-indigo-500' },
  sky:     { chip: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200', icon: 'bg-sky-600 text-white', dot: 'bg-sky-500' },
  fuchsia: { chip: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-500/20 dark:text-fuchsia-200', icon: 'bg-fuchsia-600 text-white', dot: 'bg-fuchsia-500' },
  red:     { chip: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200', icon: 'bg-red-600 text-white', dot: 'bg-red-500' },
  pink:    { chip: 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-200', icon: 'bg-pink-600 text-white', dot: 'bg-pink-500' },
  violet:  { chip: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200', icon: 'bg-violet-600 text-white', dot: 'bg-violet-500' },
  teal:    { chip: 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200', icon: 'bg-teal-600 text-white', dot: 'bg-teal-500' },
  yellow:  { chip: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-500/20 dark:text-yellow-200', icon: 'bg-yellow-500 text-white', dot: 'bg-yellow-500' },
  amber:   { chip: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200', icon: 'bg-amber-600 text-white', dot: 'bg-amber-500' },
  stone:   { chip: 'bg-stone-200 text-stone-800 dark:bg-stone-500/25 dark:text-stone-200', icon: 'bg-stone-600 text-white', dot: 'bg-stone-500' },
  gray:    { chip: 'bg-gray-200 text-gray-700 dark:bg-gray-500/25 dark:text-gray-200', icon: 'bg-gray-500 text-white', dot: 'bg-gray-400' },
}

/** 相関図など、CSS クラスを使えない描画で使う色（Tailwind の 600 前後） */
const COLOR_HEX: Record<string, string> = {
  blue: '#2563eb', purple: '#9333ea', emerald: '#059669', green: '#16a34a', orange: '#f97316',
  slate: '#475569', cyan: '#0891b2', rose: '#e11d48', lime: '#65a30d', indigo: '#4f46e5',
  sky: '#0284c7', fuchsia: '#c026d3', red: '#dc2626', pink: '#db2777', violet: '#7c3aed',
  teal: '#0d9488', yellow: '#ca8a04', amber: '#d97706', stone: '#57534e', gray: '#6b7280',
}
/** カテゴリー未判定のときの色 */
export const UNKNOWN_CATEGORY_HEX = '#94a3b8'

export function categoryHex(id: CategoryId | undefined): string {
  return id ? COLOR_HEX[getCategory(id).color] ?? COLOR_HEX.gray : UNKNOWN_CATEGORY_HEX
}

export function categoryColors(id: CategoryId) {
  return CATEGORY_COLORS[getCategory(id).color] ?? CATEGORY_COLORS.gray
}
