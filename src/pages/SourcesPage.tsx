import { BookOpen, Database, ExternalLink, FileText, GraduationCap, Info, Layers, Loader2, Search } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { SourceRecord } from '../adapters/sourceRecords'
import { entityPath, isWikiLang, sourcesPath } from '../app/paths'
import { SourceBadge } from '../components/ui/SourceBadge'
import { EmptyState, ErrorState, SkeletonLines } from '../components/ui/States'
import { ndlSearchUrl, SOURCES } from '../config/sources'
import { useCrossSearch, type CrossSource } from '../hooks/queries'
import { useDocumentTitle } from '../hooks/useUi'
import { ApiError } from '../services/http/httpClient'
import { openAlexSearchUrl } from '../services/openalex/openalex'
import { openLibrarySearchUrl } from '../services/openlibrary/openlibrary'
import { wikipediaPageUrl } from '../services/wikipedia/wikipedia'
import { settingsStore, useStore } from '../storage/localStore'
import type { WikiLang } from '../types/models'
import { formatFetchedAt } from '../utils/date'

// 横断検索（S12）。同じ言葉で複数の情報源を検索し、情報源ごとに分けて表示する。

const TABS: Array<{ id: CrossSource; label: string; icon: typeof Search; note?: string }> = [
  { id: 'wikipedia', label: '記事', icon: FileText },
  { id: 'wikidata', label: '項目', icon: Database },
  { id: 'openlibrary', label: '書籍', icon: BookOpen, note: '言葉で検索した結果です。同じ名前の別の人物・作品の本が含まれることがあります。' },
  { id: 'openalex', label: '論文', icon: GraduationCap, note: '言葉で検索した結果です（タイトル・抄録・本文に含まれるもの）。' },
]
const isTab = (v: string | null): v is CrossSource => TABS.some((t) => t.id === v)

export default function SourcesPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const settings = useStore(settingsStore)
  const q = (params.get('q') ?? '').trim()
  const lang: WikiLang = isWikiLang(params.get('lang')) ? (params.get('lang') as WikiLang) : settings.searchLang
  const tabParam = params.get('tab')
  const tab: CrossSource = isTab(tabParam) ? tabParam : 'wikipedia'
  useDocumentTitle(q ? `「${q}」の横断検索` : '横断検索')

  const [input, setInput] = useState(q)
  useEffect(() => setInput(q), [q])

  // 論文（OpenAlex）は利用枠を共有するため、タブを開いたときだけ検索する
  const results = {
    wikipedia: useCrossSearch('wikipedia', q, lang, true),
    wikidata: useCrossSearch('wikidata', q, lang, true),
    openlibrary: useCrossSearch('openlibrary', q, lang, true),
    openalex: useCrossSearch('openalex', q, lang, tab === 'openalex'),
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = input.trim()
    if (v) navigate(sourcesPath(v, lang, tab))
  }
  const current = results[tab]
  const def = TABS.find((t) => t.id === tab)!

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:px-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Layers size={24} className="text-brand-600" aria-hidden="true" /> 横断検索</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          1つの言葉で、ウィキペディア・ウィキデータ・書籍（Open Library）・論文（OpenAlex）を検索します。結果は情報源ごとに分けて表示します。
        </p>
      </div>

      <form onSubmit={submit} className="panel flex flex-wrap items-end gap-2 p-3" role="search">
        <label className="min-w-0 flex-1">
          <span className="mb-1 block text-xs font-bold text-slate-500">検索する言葉</span>
          <input value={input} onChange={(e) => setInput(e.target.value)} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0f1830]" placeholder="例：徳川家康、量子コンピューター" maxLength={200} />
        </label>
        <div className="flex gap-1" role="group" aria-label="ウィキペディア・ウィキデータの言語">
          {(['ja', 'en'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => q && navigate(sourcesPath(q, l, tab))}
              className={`rounded-lg px-2.5 py-2 text-xs font-bold ${lang === l ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
              {l === 'ja' ? '日本語' : '英語'}
            </button>
          ))}
        </div>
        <button type="submit" className="btn-primary"><Search size={16} aria-hidden="true" /> 検索</button>
      </form>

      {!q ? (
        <div className="panel"><EmptyState title="検索する言葉を入力してください">外部の情報源への問い合わせは、「検索」を押したときだけ行います。</EmptyState></div>
      ) : (
        <section className="panel overflow-hidden" aria-label="情報源ごとの結果">
          <div role="tablist" aria-label="情報源" className="flex overflow-x-auto border-b border-slate-100 dark:border-white/5">
            {TABS.map((t) => {
              const r = results[t.id]
              const selected = t.id === tab
              return (
                <button key={t.id} role="tab" type="button" aria-selected={selected} aria-controls="source-panel"
                  onClick={() => navigate(sourcesPath(q, lang, t.id), { replace: true })}
                  className={`flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-bold ${selected ? 'border-brand-600 text-brand-700 dark:text-blue-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
                  <t.icon size={16} aria-hidden="true" /> {t.label}
                  <SourceBadge source={t.id} />
                  <TabCount r={r} lazy={t.id === 'openalex' && !selected && !r.data} />
                </button>
              )
            })}
          </div>

          <div id="source-panel" role="tabpanel" aria-label={`${def.label}（${SOURCES[tab].label}）`} className="p-3 sm:p-4">
            {def.note && <p className="mb-3 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400"><Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {def.note}</p>}
            {current.isPending && <div aria-busy="true" aria-label="検索中" className="space-y-4">{[0, 1, 2].map((i) => <SkeletonLines key={i} lines={2} />)}</div>}
            {current.isError && <SourceError source={tab} error={current.error} onRetry={() => current.refetch()} q={q} />}
            {current.data && current.data.records.length === 0 && <EmptyState title={`${SOURCES[tab].label}に該当する結果はありませんでした`} />}
            {current.data && current.data.records.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-white/5">
                {current.data.records.map((r) => <li key={r.key}><RecordRow r={r} /></li>)}
              </ul>
            )}
            {current.data && (
              <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">
                {SOURCES[tab].attribution}。{current.data.total !== undefined && `${current.data.total.toLocaleString('ja-JP')} 件中 上位 ${current.data.records.length} 件を表示。`}
                取得日時：{formatFetchedAt(current.data.fetchedAt)}
                {' '}<MoreLink source={tab} q={q} lang={lang} />
              </p>
            )}
          </div>
        </section>
      )}

      {q && (
        <aside className="panel p-3 text-sm">
          <h2 className="panel-title mb-1">ほかの情報源</h2>
          <a className="link inline-flex items-center gap-1" href={ndlSearchUrl(q)} target="_blank" rel="noopener noreferrer">
            国立国会図書館サーチで「{q}」を探す <ExternalLink size={12} aria-hidden="true" />
          </a>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">外部サイトを開きます（このサイトからは国立国会図書館サーチの API を使っていません）。</p>
        </aside>
      )}
    </div>
  )
}

function TabCount({ r, lazy }: { r: ReturnType<typeof useCrossSearch>; lazy: boolean }) {
  if (lazy) return <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">開くと検索</span>
  if (r.isFetching && !r.data) return <Loader2 size={12} className="animate-spin text-slate-500 dark:text-slate-400" aria-label="検索中" />
  if (r.isError) return <span className="text-[11px] font-normal text-amber-600">失敗</span>
  if (!r.data) return null
  const n = r.data.total ?? r.data.records.length
  return <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-slate-400">{n.toLocaleString('ja-JP')}</span>
}

function RecordRow({ r }: { r: SourceRecord }) {
  const title = r.article
    ? <Link className="link font-bold" to={entityPath(r.article.lang, r.article.title)}>{r.title}</Link>
    : r.url
      ? <a className="link inline-flex items-center gap-1 font-bold" href={r.url} target="_blank" rel="noopener noreferrer">{r.title} <ExternalLink size={12} aria-hidden="true" /></a>
      : <span className="font-bold">{r.title}</span>
  return (
    <div className="py-2.5">
      <div className="flex flex-wrap items-center gap-2">{title}</div>
      {r.description && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{r.description}</p>}
      {r.meta.length > 0 && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{r.meta.join(' ・ ')}</p>}
      {r.article && r.url && (
        <a className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 hover:underline dark:text-slate-400" href={r.url} target="_blank" rel="noopener noreferrer">
          ウィキペディアで開く <ExternalLink size={11} aria-hidden="true" />
        </a>
      )}
    </div>
  )
}

function SourceError({ source, error, onRetry, q }: { source: CrossSource; error: unknown; onRetry: () => void; q: string }) {
  if (source === 'openalex' && error instanceof ApiError && error.kind === 'rate-limit') {
    return (
      <Notice>
        論文の検索は、同じ回線（IPアドレス）の利用者で共有する1日の利用枠を使い切ったか、混雑しています。時間をおいて再度お試しいただくか、
        <a className="link" href={openAlexSearchUrl(q)} target="_blank" rel="noopener noreferrer">OpenAlex のサイト</a>で検索してください。
      </Notice>
    )
  }
  return <ErrorState compact error={error} onRetry={onRetry} />
}

function MoreLink({ source, q, lang }: { source: CrossSource; q: string; lang: WikiLang }) {
  const url = source === 'openlibrary' ? openLibrarySearchUrl(q)
    : source === 'openalex' ? openAlexSearchUrl(q)
      : source === 'wikidata' ? `https://www.wikidata.org/w/index.php?search=${encodeURIComponent(q)}`
        : wikipediaPageUrl(lang, `Special:Search/${q}`)
  return <a className="link inline-flex items-center gap-0.5" href={url} target="_blank" rel="noopener noreferrer">{SOURCES[source].label}で続きを見る <ExternalLink size={11} aria-hidden="true" /></a>
}

function Notice({ children }: { children: ReactNode }) {
  return <div role="alert" className="rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">{children}</div>
}
