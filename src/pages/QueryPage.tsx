import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import {
  Award, BookOpen, Building2, Castle, Code2, ExternalLink, Film, Gamepad2, Info, Landmark, Loader2, MapPin, Music, Network,
  Search, SlidersHorizontal, UserSearch, Users, type LucideIcon, FileSpreadsheet,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { entityPath, graphPath } from '../app/paths'
import { ErrorState } from '../components/ui/States'
import { Thumb } from '../components/ui/Thumb'
import { API_CONFIG } from '../config/apiConfig'
import { getQueryTemplate, QUERY_TEMPLATES, type QueryTemplate } from '../config/queryTemplates'
import { queryResultsTable } from '../features/export/csvTables'
import { EntityInput, type EntityValue } from '../features/query/EntityInput'
import { useDocumentTitle } from '../hooks/useUi'
import { verifiedImages } from '../services/providers/explorer'
import { runTemplateQuery, type CellValue, type QueryResultItem } from '../services/query/runQuery'
import { QueryInputError, queryServiceUrl, validateValues, YEAR_RANGE, type QueryValues } from '../services/query/sparqlBuilder'
import { wikidataUrl } from '../services/wikidata/wikidata'
import { settingsStore, useStore } from '../storage/localStore'
import type { WikiLang } from '../types/models'
import { downloadCsv } from '../utils/csv'
import { formatFetchedAt, formatWikiTime } from '../utils/date'
import { dateStamp, safeFileName } from '../utils/download'

const ICONS: Record<string, LucideIcon> = { MapPin, Building2, Landmark, Castle, Film, Users, Gamepad2, Award, Music, Network, UserSearch, BookOpen }

/** 入力欄の状態（エンティティは名称も保持する） */
type FormState = Record<string, string | EntityValue | undefined>

/** URL → 入力欄。エンティティは "id=Q…" と表示用の "id_l=名称" */
function formFromParams(t: QueryTemplate, sp: URLSearchParams, useDefaults: boolean): FormState {
  const f: FormState = {}
  for (const p of t.params) {
    const v = sp.get(p.id) ?? undefined
    if (p.type === 'entity') {
      if (v) f[p.id] = { qid: v, label: sp.get(`${p.id}_l`) || v }
      else if (useDefaults && p.default) f[p.id] = p.default
    } else if (p.type === 'year') {
      f[p.id] = v ?? (useDefaults && p.default !== undefined ? String(p.default) : '')
    } else {
      f[p.id] = v ?? (useDefaults ? p.default : undefined)
    }
  }
  return f
}

const toValues = (f: FormState): QueryValues =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'object' ? v?.qid : v || undefined]))

export default function QueryPage() {
  const [sp, setSp] = useSearchParams()
  const settings = useStore(settingsStore)
  const lang: WikiLang = settings.searchLang
  const template = getQueryTemplate(sp.get('t')) ?? QUERY_TEMPLATES[0]
  const submitted = sp.get('go') === '1'
  useDocumentTitle(`条件検索：${template.title}`)

  const [form, setForm] = useState<FormState>(() => formFromParams(template, sp, !submitted))
  const [inputError, setInputError] = useState<string>()
  // テンプレートを切り替えたら入力欄を初期値に戻す
  useEffect(() => { setForm(formFromParams(template, sp, !submitted)); setInputError(undefined) }, [template.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const runValues = useMemo(() => (submitted ? toValues(formFromParams(template, sp, false)) : undefined), [sp, template, submitted])

  const selectTemplate = (id: string) => setSp({ t: id })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const values = toValues(form)
    try {
      validateValues(template, values)
    } catch (err) {
      setInputError(err instanceof QueryInputError ? err.message : '入力内容を確認してください')
      return
    }
    setInputError(undefined)
    const next = new URLSearchParams({ t: template.id })
    for (const [k, v] of Object.entries(form)) {
      if (!v) continue
      if (typeof v === 'object') { next.set(k, v.qid); next.set(`${k}_l`, v.label) } else next.set(k, v)
    }
    next.set('go', '1')
    setSp(next)
  }

  return (
    <div className="mx-auto grid max-w-[1600px] gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="min-w-0 space-y-3" aria-label="検索テンプレート">
        <div className="panel p-3">
          <h1 className="mb-1 flex items-center gap-2 px-1 text-lg font-bold"><SlidersHorizontal size={18} className="text-brand-600" aria-hidden="true" /> 条件検索</h1>
          <p className="mb-2 px-1 text-xs text-slate-500 dark:text-slate-400">ウィキデータの情報から、条件に合う項目を探します。テンプレートを選んでください。</p>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
            {QUERY_TEMPLATES.map((t) => {
              const Icon = ICONS[t.icon] ?? Search
              const active = t.id === template.id
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => selectTemplate(t.id)} aria-current={active ? 'true' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm ${active ? 'bg-brand-600 font-bold text-white' : 'hover:bg-brand-50 dark:hover:bg-brand-600/15'}`}>
                    <Icon size={17} aria-hidden="true" className={active ? '' : 'text-brand-600'} />
                    <span className="min-w-0 flex-1">{t.title}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        <form className="panel p-4 sm:p-5" onSubmit={onSubmit} aria-labelledby="tpl-h" noValidate>
          <h2 id="tpl-h" className="text-xl font-bold">{template.title}</h2>
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">{template.description}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {template.params.map((p) => {
              if (p.type === 'entity') {
                return (
                  <EntityInput key={p.id} label={p.label} required={p.required} placeholder={p.placeholder} lang={lang}
                    value={form[p.id] as EntityValue | undefined}
                    onChange={(v) => setForm((f) => ({ ...f, [p.id]: v }))} />
                )
              }
              if (p.type === 'year') {
                return (
                  <label key={p.id} className="block">
                    <span className="mb-1 block text-sm font-bold">{p.label}{p.required && <span className="ml-1 text-xs font-normal text-rose-600">必須</span>}</span>
                    <input type="number" inputMode="numeric" min={YEAR_RANGE.min} max={YEAR_RANGE.max} step={1}
                      value={(form[p.id] as string) ?? ''} placeholder="西暦（例：1980）"
                      onChange={(e) => setForm((f) => ({ ...f, [p.id]: e.target.value }))}
                      className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0f1830]" />
                  </label>
                )
              }
              return (
                <label key={p.id} className="block">
                  <span className="mb-1 block text-sm font-bold">{p.label}</span>
                  <select value={(form[p.id] as string) ?? ''} onChange={(e) => setForm((f) => ({ ...f, [p.id]: e.target.value }))}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0f1830]">
                    {p.options.map((o) => <option key={o.qid} value={o.qid}>{o.label}</option>)}
                  </select>
                </label>
              )
            })}
          </div>
          {inputError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200" role="alert">{inputError}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primary"><Search size={16} aria-hidden="true" /> この条件で探す</button>
            <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <Info size={13} aria-hidden="true" /> 結果は記事の多い順などに最大 50 件ずつ表示します。条件によっては 1 分近くかかることがあります。
            </p>
          </div>
          {template.notes && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">※ {template.notes}</p>}
        </form>

        {runValues && <Results key={sp.toString()} template={template} values={runValues} lang={lang} />}
      </div>
    </div>
  )
}

function Results({ template: t, values, lang }: { template: QueryTemplate; values: QueryValues; lang: WikiLang }) {
  const q = useInfiniteQuery({
    queryKey: ['template-query', t.id, values, lang],
    queryFn: ({ pageParam, signal }) => runTemplateQuery(t, values, lang, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
    staleTime: API_CONFIG.cacheMs,
    gcTime: API_CONFIG.cacheMs,
    retry: false,
  })
  const items = useMemo(() => {
    const seen = new Set<string>()
    return (q.data?.pages ?? []).flatMap((p) => p.items).filter((i) => (seen.has(i.key) ? false : (seen.add(i.key), true)))
  }, [q.data])
  const files = [...new Set(items.map((i) => i.imageFile).filter((f): f is string => !!f))].sort()
  const images = useQuery({
    queryKey: ['images', files],
    queryFn: ({ signal }) => verifiedImages(files, signal),
    enabled: files.length > 0,
    staleTime: API_CONFIG.cacheMs,
    retry: false,
  })
  const first = q.data?.pages[0]

  if (q.isPending) {
    return (
      <section className="panel flex items-center gap-3 p-6 text-sm" role="status">
        <Loader2 size={20} className="animate-spin text-brand-600" aria-hidden="true" />
        <div>
          <p className="font-bold">ウィキデータに問い合わせています…</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">条件によっては 1 分近くかかります。このままお待ちください。</p>
        </div>
      </section>
    )
  }
  // 2 ページ目以降の失敗では、取得済みの結果を残したままエラーを出す
  if (q.isError && !q.data) {
    return (
      <section className="space-y-2">
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
        <p className="px-1 text-xs text-slate-500">時間がかかりすぎる場合は、期間を短くする・国や場所を絞るなど、条件を狭めてお試しください。</p>
      </section>
    )
  }

  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="res-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="res-h" className="text-lg font-bold">検索結果 <span className="text-sm font-normal text-slate-500">{items.length}件{q.hasNextPage ? '（続きあり）' : ''}</span></h2>
        {first && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            取得日時：{formatFetchedAt(first.fetchedAt)}
            {items.length > 0 && (
              <button type="button" className="btn-outline !min-h-8 !px-2.5 text-xs" title="読み込み済みの結果を CSV で保存"
                onClick={() => downloadCsv(`${safeFileName(`条件検索_${t.title}`)}_${dateStamp()}.csv`, queryResultsTable(t, items, lang, first.fetchedAt, first.query))}>
                <FileSpreadsheet size={14} aria-hidden="true" /> CSV
              </button>
            )}
          </p>
        )}
      </div>
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">条件に合う項目は見つかりませんでした。</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {items.map((it, i) => <ResultRow key={it.key} item={it} index={i} template={t} lang={lang} image={it.imageFile ? images.data?.get(it.imageFile) : undefined} imagePending={images.isPending && !!it.imageFile} />)}
        </ul>
      )}
      {q.hasNextPage && (
        <button type="button" className="btn-outline mt-4 w-full" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" /> 読み込み中…</> : 'さらに読み込む'}
        </button>
      )}
      {q.isError && <div className="mt-2"><ErrorState compact error={q.error} onRetry={() => q.fetchNextPage()} /></div>}

      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">
        <p>出典：ウィキデータ（CC0）。各項目の情報はウィキデータの登録内容をそのまま表示しており、登録のないものは「未取得」と表示します。紀元前の日付と、月・年までしか分からないユリウス暦の日付は、検索サービスの形式から正確に復元できないため、ここでは表示していません（詳細画面で確認できます）。画像はウィキメディア・コモンズでライセンスを確認できたものだけを表示します。</p>
        {first && (
          <details>
            <summary className="flex cursor-pointer items-center gap-1.5"><Code2 size={13} aria-hidden="true" /> 使用した問い合わせ（SPARQL）を見る</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{first.query}</pre>
            <a className="link mt-1 inline-flex items-center gap-1" href={queryServiceUrl(first.query)} target="_blank" rel="noopener noreferrer">
              Wikidata Query Service で同じ問い合わせを開く <ExternalLink size={11} aria-hidden="true" />
            </a>
          </details>
        )}
      </div>
    </section>
  )
}

function ResultRow({ item: it, index, template: t, lang, image, imagePending }: {
  item: QueryResultItem; index: number; template: QueryTemplate; lang: WikiLang
  image?: import('../types/models').ImageAsset; imagePending: boolean
}) {
  const name = it.title ?? it.label ?? `名称未取得（${it.qid}）`
  return (
    <li className="flex gap-3 py-2.5">
      <span className="w-6 shrink-0 pt-3 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{index + 1}</span>
      <Thumb image={image} category={imagePending ? undefined : 'other'} alt={name} size={56} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {it.title
            ? <Link to={entityPath(lang, it.title)} className="link font-bold">{name}</Link>
            : (
              <a className="link inline-flex items-center gap-0.5 font-bold" href={wikidataUrl(it.qid)} target="_blank" rel="noopener noreferrer"
                title="表示中の言語の記事がないため、ウィキデータを開きます">{name} <ExternalLink size={11} aria-hidden="true" /></a>
            )}
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{it.qid}</span>
        </div>
        {it.description && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{it.description}</p>}
        <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
          {t.columns.map((c) => (
            <div key={c.var} className="flex gap-1">
              <dt className="text-slate-500 dark:text-slate-400">{c.label}</dt>
              <dd>{it.cells[c.var]?.length ? it.cells[c.var].map((v, i) => <span key={i}>{i > 0 && '、'}<Cell v={v} lang={lang} /></span>) : <span className="text-slate-500 dark:text-slate-400">未取得</span>}</dd>
            </div>
          ))}
        </dl>
      </div>
      {it.title && (
        <Link to={graphPath(lang, it.title)} className="hidden shrink-0 self-center rounded-lg px-2 py-1 text-xs text-brand-700 hover:bg-brand-50 sm:block dark:text-blue-300 dark:hover:bg-brand-600/15" title="相関図で見る">
          <Network size={16} aria-label="相関図で見る" />
        </Link>
      )}
    </li>
  )
}

function Cell({ v }: { v: CellValue; lang: WikiLang }) {
  switch (v.type) {
    case 'date': return <>{formatWikiTime(v.time)}</>
    case 'entity': return <>{v.label ?? <span className="text-slate-500 dark:text-slate-400">名称未取得（{v.qid}）</span>}</>
    case 'relation': return <span className="font-bold">{v.label}</span>
    case 'text': return <>{v.value}</>
  }
}
