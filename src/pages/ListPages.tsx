import { Clock, Search, Star, StickyNote, Trash2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { entityPath, searchPath } from '../app/paths'
import { CategoryBadge, CategoryIcon } from '../components/ui/CategoryIcon'
import { EmptyState } from '../components/ui/States'
import { CATEGORY_DISPLAY_ORDER, getCategory } from '../config/categories'
import { BackupControls } from '../features/backup/BackupControls'
import { useDocumentTitle } from '../hooks/useUi'
import {
  FAVORITE_MEMO_MAX, favoritesStore, historyStore, removeFavorite, removeHistory, settingsStore, updateFavoriteMemo, useStore,
} from '../storage/localStore'
import type { CategoryId, Favorite } from '../types/models'
import { formatFetchedAt } from '../utils/date'

type FavoriteSort = 'added-desc' | 'added-asc' | 'title' | 'category'
const SORT_LABELS: Record<FavoriteSort, string> = {
  'added-desc': '登録の新しい順', 'added-asc': '登録の古い順', title: '名前順', category: 'カテゴリー順',
}
const collator = new Intl.Collator('ja')
const addedTime = (f: Favorite) => Date.parse(f.addedAt) || 0

export function sortFavorites(list: Favorite[], sort: FavoriteSort): Favorite[] {
  const c = [...list]
  switch (sort) {
    case 'added-asc': return c.sort((a, b) => addedTime(a) - addedTime(b))
    case 'title': return c.sort((a, b) => collator.compare(a.title, b.title))
    case 'category': return c.sort((a, b) => CATEGORY_DISPLAY_ORDER.indexOf(a.category) - CATEGORY_DISPLAY_ORDER.indexOf(b.category) || collator.compare(a.title, b.title))
    default: return c.sort((a, b) => addedTime(b) - addedTime(a))
  }
}

/** お気に入り一覧（要件 6.11：登録・解除・一覧・カテゴリー分類・並び替え・メモ・JSON バックアップ） */
export function FavoritesPage() {
  useDocumentTitle('お気に入り')
  const favorites = useStore(favoritesStore)
  const [category, setCategory] = useState<CategoryId | 'all'>('all')
  const [sort, setSort] = useState<FavoriteSort>('added-desc')

  const counts = new Map<CategoryId, number>()
  for (const f of favorites) counts.set(f.category, (counts.get(f.category) ?? 0) + 1)
  const present = CATEGORY_DISPLAY_ORDER.filter((c) => counts.has(c))
  const activeCategory = category !== 'all' && counts.has(category) ? category : 'all'
  const shown = sortFavorites(activeCategory === 'all' ? favorites : favorites.filter((f) => f.category === activeCategory), sort)

  return (
    <div className="mx-auto max-w-3xl px-3 py-6 sm:px-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Star size={22} className="text-amber-500" aria-hidden="true" /> お気に入り</h1>
        <BackupControls compact />
      </div>
      {favorites.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="カテゴリーで絞り込む">
            <FilterChip active={activeCategory === 'all'} onClick={() => setCategory('all')}>すべて（{favorites.length}）</FilterChip>
            {present.map((c) => (
              <FilterChip key={c} active={activeCategory === c} onClick={() => setCategory(c)}>{getCategory(c).label}（{counts.get(c)}）</FilterChip>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <span className="text-slate-500 dark:text-slate-400">並び替え</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as FavoriteSort)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-[#0f1830]">
              {(Object.keys(SORT_LABELS) as FavoriteSort[]).map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}
            </select>
          </label>
        </div>
      )}
      <div className="panel">
        {favorites.length === 0 ? (
          <EmptyState title="お気に入りはまだありません" icon={<Star size={36} className="text-slate-300" aria-hidden="true" />}>
            詳細画面の「お気に入り」ボタンで登録できます。バックアップの JSON を読み込むこともできます。
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {shown.map((f) => <FavoriteRow key={f.key} f={f} />)}
          </ul>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        お気に入りとメモはこのブラウザ内にだけ保存されます。ブラウザのデータを削除すると消えるため、控えを残すときは JSON で書き出してください。
      </p>
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${active ? 'border-brand-500 bg-brand-50 font-bold text-brand-700 dark:bg-brand-600/20 dark:text-blue-200' : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'}`}>
      {children}
    </button>
  )
}

function FavoriteRow({ f }: { f: Favorite }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(f.memo ?? '')
  const [error, setError] = useState(false)
  const save = () => {
    const r = updateFavoriteMemo(f.key, draft)
    setError(!r.ok)
    if (r.ok) setEditing(false)
  }
  return (
    <li className="p-3">
      <div className="flex items-center gap-3">
        <CategoryIcon id={f.category} size={40} />
        <Link to={entityPath(f.lang, f.title)} className="min-w-0 flex-1 hover:text-brand-700 dark:hover:text-brand-500">
          <span className="flex flex-wrap items-center gap-2 font-bold">{f.title} <CategoryBadge id={f.category} /></span>
          {f.description && <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{f.description}</span>}
          <span className="block text-xs text-slate-500 dark:text-slate-400">{f.lang === 'ja' ? '日本語版' : '英語版'}・登録 {formatFetchedAt(f.addedAt)}</span>
        </Link>
        <button type="button" onClick={() => { setDraft(f.memo ?? ''); setEditing((v) => !v) }} className="btn-ghost !min-h-9 !px-2" aria-expanded={editing}
          aria-label={`${f.title} のメモを${f.memo ? '編集' : '書く'}`}>
          <StickyNote size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => removeFavorite(f.key)} className="btn-ghost !min-h-9 !px-2" aria-label={`${f.title} をお気に入りから外す`}>
          <X size={18} />
        </button>
      </div>
      {editing ? (
        <div className="mt-2 pl-[52px]">
          <label className="block text-xs text-slate-500 dark:text-slate-400" htmlFor={`memo-${f.key}`}>メモ（{FAVORITE_MEMO_MAX} 字まで。このブラウザ内にだけ保存）</label>
          <textarea id={`memo-${f.key}`} value={draft} maxLength={FAVORITE_MEMO_MAX} rows={3} onChange={(e) => setDraft(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0f1830]" />
          <div className="mt-1 flex items-center gap-2">
            <button type="button" className="btn-primary !min-h-9 text-sm" onClick={save}>保存</button>
            <button type="button" className="btn-ghost !min-h-9 text-sm" onClick={() => setEditing(false)}>キャンセル</button>
            <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">{draft.length}/{FAVORITE_MEMO_MAX}</span>
          </div>
          {error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">保存できませんでした（容量不足・プライベートモードなど）</p>}
        </div>
      ) : f.memo && (
        <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-violet-50 px-3 py-2 text-sm text-slate-700 sm:ml-[52px] dark:bg-violet-500/10 dark:text-slate-200">
          <span className="mr-1 text-xs font-bold text-violet-700 dark:text-violet-300">メモ</span>{f.memo}
        </p>
      )}
    </li>
  )
}

export function HistoryPage() {
  useDocumentTitle('検索履歴')
  const history = useStore(historyStore)
  const { historyEnabled } = useStore(settingsStore)
  return (
    <div className="mx-auto max-w-3xl px-3 py-6 sm:px-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Clock size={22} className="text-brand-600" aria-hidden="true" /> 検索履歴</h1>
        {history.length > 0 && (
          <button type="button" className="btn-outline" onClick={() => { if (window.confirm('検索履歴をすべて削除しますか？')) historyStore.write([]) }}>
            <Trash2 size={16} aria-hidden="true" /> すべて削除
          </button>
        )}
      </div>
      {!historyEnabled && (
        <p className="mb-3 rounded-lg bg-slate-200/70 px-3 py-2 text-sm dark:bg-white/5">
          現在、検索履歴の保存はオフです。<Link to="/settings" className="link">設定</Link>で変更できます。
        </p>
      )}
      <div className="panel">
        {history.length === 0 ? (
          <EmptyState title="検索履歴はありません" icon={<Clock size={36} className="text-slate-300" aria-hidden="true" />} />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {history.map((h) => (
              <li key={`${h.lang}:${h.query}:${h.searchedAt}`} className="flex items-center gap-3 px-4 py-2.5">
                <Search size={16} className="shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <Link to={searchPath(h.query, h.lang)} className="min-w-0 flex-1 hover:text-brand-700 dark:hover:text-brand-500">
                  <span className="font-medium">{h.query}</span>
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{h.lang === 'ja' ? '日本語版' : '英語版'}・{formatFetchedAt(h.searchedAt)}</span>
                </Link>
                <button type="button" onClick={() => removeHistory(h)} className="btn-ghost !min-h-9 !px-2" aria-label={`「${h.query}」を履歴から削除`}>
                  <X size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export function NotFoundPage() {
  useDocumentTitle('ページが見つかりません')
  return (
    <div className="mx-auto max-w-xl px-3 py-10">
      <div className="panel">
        <EmptyState title="ページが見つかりません">
          <Link to="/" className="link">ホームに戻る</Link>
        </EmptyState>
      </div>
    </div>
  )
}
