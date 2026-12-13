import { ArrowRight, FileSpreadsheet, Filter, Info, Languages, Layers, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { entityPath, graphPath, isWikiLang, searchPath, sourcesPath } from '../app/paths'
import { CategoryIcon } from '../components/ui/CategoryIcon'
import { EmptyState, ErrorState } from '../components/ui/States'
import { Thumb } from '../components/ui/Thumb'
import { CATEGORIES, CATEGORY_DISPLAY_ORDER, getCategory } from '../config/categories'
import { searchResultsTable } from '../features/export/csvTables'
import { ResultCard, ResultCardSkeleton } from '../features/search/ResultCard'
import { useEnrichment, useSearchResults } from '../hooks/queries'
import { useDocumentTitle } from '../hooks/useUi'
import { settingsStore, updateSettings, useStore } from '../storage/localStore'
import type { CategoryId, SearchResult, WikiLang } from '../types/models'
import { downloadCsv } from '../utils/csv'
import { dateStamp, safeFileName } from '../utils/download'

export function SearchPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const settings = useStore(settingsStore)
  const q = (params.get('q') ?? '').trim()
  const lang: WikiLang = isWikiLang(params.get('lang')) ? (params.get('lang') as WikiLang) : settings.searchLang
  const catParam = params.get('cat')
  const cat = CATEGORIES.some((c) => c.id === catParam) ? (catParam as CategoryId) : undefined
  useDocumentTitle(q ? `「${q}」の検索結果` : cat ? getCategory(cat).label : '検索')

  // URL の言語を検索ボックスの言語設定にもそろえる
  useEffect(() => {
    if (lang !== settings.searchLang) updateSettings({ searchLang: lang })
  }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const search = useSearchResults(lang, q)
  const results = useMemo(() => search.data?.pages.flatMap((p) => p.results) ?? [], [search.data])
  const enrich = useEnrichment(results)
  const [selected, setSelected] = useState<SearchResult | undefined>()
  useEffect(() => setSelected(undefined), [q, lang])

  const counts = useMemo(() => {
    const m = new Map<CategoryId, number>()
    for (const r of results) {
      const c = enrich.categoryOf(r)
      if (c) m.set(c, (m.get(c) ?? 0) + 1)
    }
    return m
  }, [results, enrich])

  const visible = cat ? results.filter((r) => enrich.categoryOf(r) === cat) : results
  const first = search.data?.pages[0]
  const setCat = (c?: CategoryId) => navigate(searchPath(q, lang, c), { replace: true })
  const switchLang = (l: WikiLang) => navigate(searchPath(q, l, cat))

  if (!q) return <NoQuery cat={cat} lang={lang} />

  const preview = selected ?? visible[0]
  const exportCsv = () => downloadCsv(`${safeFileName(`検索_${q}`)}_${dateStamp()}.csv`, searchResultsTable({
    query: q, lang, results: visible, categoryOf: enrich.categoryOf, categoriesFailed: enrich.categoriesFailed,
    categoriesLoading: enrich.categoriesLoading, fetchedAt: search.dataUpdatedAt, filter: cat,
  }))

  return (
    <div className="mx-auto grid max-w-[1600px] gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_340px]">
      {/* 左サイドバー */}
      <aside className="space-y-4 lg:sticky lg:top-[72px] lg:self-start" aria-label="絞り込み">
        <section className="panel hidden p-3 lg:block">
          <h2 className="panel-title mb-2 px-1"><Languages size={15} aria-hidden="true" /> 検索対象</h2>
          <div className="grid grid-cols-2 gap-1">
            {(['ja', 'en'] as const).map((l) => (
              <button key={l} type="button" onClick={() => switchLang(l)} aria-pressed={lang === l}
                className={`rounded-lg px-2 py-2 text-sm font-medium ${lang === l ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300'}`}>
                {l === 'ja' ? '日本語版' : '英語版'}
              </button>
            ))}
          </div>
        </section>

        <section className="panel p-3">
          <h2 className="panel-title mb-2 px-1"><Filter size={15} aria-hidden="true" /> カテゴリーで絞り込み</h2>
          <ul className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
            <li className="shrink-0">
              <FilterButton active={!cat} onClick={() => setCat(undefined)} label="すべて" count={results.length} />
            </li>
            {CATEGORY_DISPLAY_ORDER.filter((c) => counts.has(c) || c === cat).map((c) => (
              <li key={c} className="shrink-0">
                <FilterButton active={cat === c} onClick={() => setCat(c)} label={getCategory(c).label} count={counts.get(c) ?? 0} category={c} />
              </li>
            ))}
            {enrich.categoriesLoading && (
              <li className="flex shrink-0 items-center gap-1.5 px-2 py-1.5 text-xs text-slate-500 dark:text-slate-400"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> 判定中…</li>
            )}
          </ul>
          {enrich.categoriesFailed && (
            <p className="mt-2 px-1 text-xs text-amber-700 dark:text-amber-300">
              カテゴリーを判定できませんでした（提供元の混雑など）。<button type="button" className="link" onClick={enrich.retryCategories}>再試行</button>
            </p>
          )}
          <p className="mt-2 hidden px-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 lg:block">
            カテゴリーはウィキデータの分類から判定しています。読み込み済みの結果だけが対象です。
          </p>
        </section>
      </aside>

      {/* 中央: 検索結果 */}
      <section className="min-w-0" aria-labelledby="results-h">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h1 id="results-h" className="text-xl font-bold">
            「{q}」の検索結果
            {cat && <span className="ml-2 text-base font-medium text-slate-500">／ {getCategory(cat).label}</span>}
          </h1>
          {first && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <span>
                {first.totalHits !== undefined ? `約 ${first.totalHits.toLocaleString('ja-JP')} 件` : '件数不明'}
                ・{lang === 'ja' ? '日本語版' : '英語版'}ウィキペディア
              </span>
              {visible.length > 0 && (
                <button type="button" className="btn-outline !min-h-8 !px-2.5 text-xs" onClick={exportCsv} title="読み込み済みの結果（絞り込み中はその結果）を CSV で保存">
                  <FileSpreadsheet size={14} aria-hidden="true" /> CSV
                </button>
              )}
            </p>
          )}
        </div>

        <div className="mb-3 flex gap-1 lg:hidden">
          {(['ja', 'en'] as const).map((l) => (
            <button key={l} type="button" onClick={() => switchLang(l)} aria-pressed={lang === l}
              className={`min-h-8 rounded-full px-3 py-1 text-xs font-medium ${lang === l ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
              {l === 'ja' ? '日本語版' : '英語版'}
            </button>
          ))}
        </div>

        <p className="mb-3 text-sm">
          <Link to={sourcesPath(q, lang)} className="link inline-flex items-center gap-1 font-bold">
            <Layers size={14} aria-hidden="true" /> 書籍・論文など、ほかの情報源でも「{q}」を探す（横断検索）
          </Link>
        </p>

        {first?.suggestion && (
          <p className="mb-3 text-sm">
            もしかして：<Link to={searchPath(first.suggestion, lang)} className="link font-bold">{first.suggestion}</Link>
          </p>
        )}

        {search.isPending && (
          <div className="space-y-3" aria-busy="true" aria-label="検索中">
            {Array.from({ length: 5 }, (_, i) => <ResultCardSkeleton key={i} />)}
          </div>
        )}
        {search.isError && <ErrorState error={search.error} onRetry={() => search.refetch()} />}

        {search.isSuccess && results.length === 0 && (
          <div className="panel">
            <EmptyState title="該当する記事が見つかりませんでした">
              表記を変えるか、{lang === 'ja' ? '英語版' : '日本語版'}で
              <button type="button" className="link" onClick={() => switchLang(lang === 'ja' ? 'en' : 'ja')}>検索し直してください</button>。
            </EmptyState>
          </div>
        )}

        {search.isSuccess && results.length > 0 && visible.length === 0 && (
          <div className="panel">
            <EmptyState title={`読み込んだ結果に「${getCategory(cat!).label}」はありません`}>
              <button type="button" className="link" onClick={() => setCat(undefined)}>絞り込みを解除</button>するか、さらに読み込んでください。
            </EmptyState>
          </div>
        )}

        <ul className="space-y-3">
          {visible.map((r) => (
            <li key={r.id}>
              <ResultCard result={r} category={enrich.categoryOf(r)} icon={enrich.iconOf(r)} image={enrich.imageOf(r)} selected={preview?.id === r.id} onSelect={() => setSelected(r)} />
            </li>
          ))}
        </ul>

        {search.hasNextPage && (
          <div className="mt-4 text-center">
            <button type="button" className="btn-outline px-6" onClick={() => search.fetchNextPage()} disabled={search.isFetchingNextPage}>
              {search.isFetchingNextPage ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" /> 読み込み中…</> : 'さらに読み込む'}
            </button>
          </div>
        )}
        {search.isFetchNextPageError && <div className="mt-3"><ErrorState compact error={search.error} onRetry={() => search.fetchNextPage()} /></div>}
      </section>

      {/* 右: プレビュー */}
      <aside className="hidden xl:block" aria-label="選択中の記事">
        {preview && (
          <div className="panel sticky top-[72px] overflow-hidden">
            <div className="flex justify-center bg-slate-50 p-4 dark:bg-white/[0.03]">
              <Thumb image={enrich.imageOf(preview)} category={enrich.iconOf(preview)} alt={preview.title} size={180} rounded="rounded-xl" />
            </div>
            <div className="p-4">
              <h2 className="text-lg font-bold leading-snug">{preview.title}</h2>
              {preview.description && <p className="text-sm text-slate-500 dark:text-slate-400">{preview.description}</p>}
              {preview.extract && <p className="mt-2 line-clamp-6 text-sm">{preview.extract}</p>}
              {enrich.imageOf(preview) && (
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                  画像：{enrich.imageOf(preview)!.artist ?? '作者不明'} / {enrich.imageOf(preview)!.licenseName}（ウィキメディア・コモンズ）
                </p>
              )}
              <Link to={entityPath(preview.lang, preview.title)} className="btn-primary mt-3 w-full">
                詳細を見る <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {!preview.isDisambiguation && (
                <Link to={graphPath(preview.lang, preview.title)} className="btn-outline mt-2 w-full">相関図で見る</Link>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}

function FilterButton({ active, onClick, label, count, category }: { active: boolean; onClick: () => void; label: string; count: number; category?: CategoryId }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${
        active ? 'bg-brand-600 font-bold text-white shadow-sm shadow-brand-600/30 [&_span.tabular-nums]:text-blue-100' : 'hover:bg-brand-50 hover:text-brand-800 dark:hover:bg-brand-600/20 dark:hover:text-white'
      }`}
    >
      {category ? <CategoryIcon id={category} size={22} /> : <span className="h-[22px] w-[22px] rounded-md bg-slate-200 dark:bg-white/10" aria-hidden="true" />}
      <span className="flex-1">{label}</span>
      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{count}</span>
    </button>
  )
}

/** 検索語がない場合（カテゴリーから来た場合を含む） */
function NoQuery({ cat, lang }: { cat?: CategoryId; lang: WikiLang }) {
  const def = cat ? getCategory(cat) : undefined
  return (
    <div className="mx-auto max-w-3xl px-3 py-8 sm:px-5">
      <div className="panel p-6">
        {def ? (
          <>
            <div className="flex items-center gap-3">
              <CategoryIcon id={def.id} size={48} />
              <div>
                <h1 className="text-xl font-bold">{def.label}</h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">調べたいキーワードを上の検索ボックスに入力するか、例から選んでください。</p>
              </div>
            </div>
            <h2 className="panel-title mb-2 mt-5">例</h2>
            <ul className="flex flex-wrap gap-2">
              {def.examples.map((k) => (
                <li key={k}>
                  <Link to={entityPath('ja', k)} className="chip bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-brand-50 hover:text-brand-700 dark:bg-white/5 dark:text-slate-200">{k}</Link>
                </li>
              ))}
            </ul>
            <p className="mt-5 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              カテゴリーに属する項目の一覧表示は、第3段階（ウィキデータ条件検索）で追加予定です。現在は検索結果をカテゴリーで絞り込めます。
            </p>
          </>
        ) : (
          <EmptyState title="キーワードを入力してください">上の検索ボックスから、人物・企業・場所などを検索できます（{lang === 'ja' ? '日本語版' : '英語版'}ウィキペディア）。</EmptyState>
        )}
      </div>
    </div>
  )
}
