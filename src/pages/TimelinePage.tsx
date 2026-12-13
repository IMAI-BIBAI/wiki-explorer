import { ArrowRight, CalendarRange, ExternalLink, Info, List, Loader2, Minus, Network, Plus, Scan, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { PrintButton } from '../components/ui/PrintButton'
import { Link, useParams, useSearchParams } from 'react-router'
import { entityPath, graphPath, isWikiLang } from '../app/paths'
import { EmptyState, ErrorState, SkeletonLines } from '../components/ui/States'
import {
  eventSpan, eventStatementUrl, TIMELINE_KIND_ORDER, TIMELINE_KINDS, type TimelineEvent, type TimelineKind, type UndatedItem,
} from '../adapters/timeline'
import { PARTICIPATION_LIMIT, WORK_LIMIT } from '../services/providers/timeline'
import { wikipediaPageUrl } from '../services/wikipedia/wikipedia'
import { EntityInput } from '../features/query/EntityInput'
import { eventDateText, eventTitle, LABEL_ROOM, TimelineChart, type TimelineRow } from '../features/timeline/TimelineChart'
import { useEntityDetail, useTimelines } from '../hooks/queries'
import { useDocumentTitle, useMediaQuery } from '../hooks/useUi'
import { isQid, wikidataUrl } from '../services/wikidata/wikidata'
import type { WikiLang } from '../types/models'
import { formatWikiTime } from '../utils/date'
import { astroToInputYear, inputYearToAstro, precisionLabel } from '../utils/timeScale'

/** 比べられる項目の数（中心の項目を含む） */
const MAX_ROWS = 3
const MAX_PX_PER_YEAR = 2400
const MIN_YEAR = -10000
const MAX_YEAR = 3000

export default function TimelinePage() {
  const params = useParams()
  const lang: WikiLang = isWikiLang(params.lang) ? params.lang : 'ja'
  const title = params.title ?? ''
  const [search, setSearch] = useSearchParams()
  const compare = (search.get('with') ?? '').split(',').filter(isQid).slice(0, MAX_ROWS - 1)

  const detail = useEntityDetail(lang, title)
  const entity = detail.data?.entity
  const mainQid = entity?.qid
  const qids = mainQid ? [mainQid, ...compare.filter((q) => q !== mainQid)] : []
  const results = useTimelines(qids, lang)
  const entityTitle = entity?.title ?? title
  useDocumentTitle(`${entityTitle} の年表`)

  const isMobile = useMediaQuery('(max-width: 767px)')
  const [view, setView] = useState<'chart' | 'list'>(() => (window.matchMedia('(max-width: 767px)').matches ? 'list' : 'chart'))
  const [hidden, setHidden] = useState<Set<TimelineKind>>(new Set())
  const [selected, setSelected] = useState<{ e: TimelineEvent; row: string }>()
  const [pxPerYear, setPxPerYear] = useState<number>()
  const [range, setRange] = useState<[number, number]>()
  const chartRef = useRef<HTMLDivElement>(null)
  const pendingScroll = useRef<number | null>(null)

  const rows: TimelineRow[] = qids.map((qid, i) => {
    const d = results[i]?.data
    const name = i === 0 ? entityTitle : d?.title ?? d?.label ?? qid
    return { id: qid, title: name, events: (d?.events ?? []).filter((e) => !hidden.has(e.kind)) }
  })
  const allEvents = qids.flatMap((_, i) => results[i]?.data?.events ?? [])
  const kindCounts = new Map<TimelineKind, number>()
  for (const e of allEvents) kindCounts.set(e.kind, (kindCounts.get(e.kind) ?? 0) + 1)

  // 横軸の範囲: 表示中の出来事全体（利用者が年代を指定したらその範囲も含める）
  const visibleEvents = rows.flatMap((r) => r.events)
  const dataDomain = useMemo<[number, number] | undefined>(() => {
    if (!visibleEvents.length) return undefined
    let a = Infinity, b = -Infinity
    for (const e of visibleEvents) { const [s, t] = eventSpan(e); a = Math.min(a, s); b = Math.max(b, t) }
    const pad = Math.max(2, (b - a) * 0.04)
    return [Math.floor(a - pad), Math.ceil(b + pad)]
  // 出来事の組み合わせが変わったときだけ計算し直す
  }, [visibleEvents.map((e) => e.id).join('|')])
  const domain: [number, number] | undefined = dataDomain && (range ? [Math.min(dataDomain[0], range[0]), Math.max(dataDomain[1], range[1])] : dataDomain)

  const containerWidth = () => chartRef.current?.clientWidth ?? 900
  // 全体表示: 右端の出来事の名前まで画面に収まるよう、名前の余白を除いた幅に合わせる
  const fitPx = (d: [number, number]) => Math.max(40, containerWidth() - LABEL_ROOM) / Math.max(1, d[1] - d[0])

  // データが届いたら全体が収まる拡大率にする
  const domainKey = domain ? `${domain[0]}:${domain[1]}` : ''
  useEffect(() => {
    if (!domain || range) return
    setPxPerYear(fitPx(domain))
    pendingScroll.current = 0
  }, [domainKey, view])

  useLayoutEffect(() => {
    if (pendingScroll.current !== null && chartRef.current) {
      chartRef.current.scrollLeft = pendingScroll.current
      pendingScroll.current = null
    }
  })

  const px = pxPerYear ?? (domain ? fitPx(domain) : 1)
  const minPx = domain ? fitPx(domain) * 0.8 : 0.01

  /** 画面の中央の年を保ったまま拡大・縮小する */
  const zoom = (factor: number) => {
    const el = chartRef.current
    if (!el || !domain) return
    const center = domain[0] + (el.scrollLeft + el.clientWidth / 2) / px
    const next = Math.min(MAX_PX_PER_YEAR, Math.max(minPx, px * factor))
    setPxPerYear(next)
    pendingScroll.current = Math.max(0, (center - domain[0]) * next - el.clientWidth / 2)
  }
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  // Ctrl + ホイールで拡大・縮小（通常のホイールはページのスクロールのまま）
  useEffect(() => {
    const el = chartRef.current
    if (!el) return
    const onWheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey) return
      ev.preventDefault()
      zoomRef.current(ev.deltaY < 0 ? 1.25 : 0.8)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [view, domainKey])

  const fitAll = () => { setRange(undefined); if (dataDomain) { setPxPerYear(fitPx(dataDomain)); pendingScroll.current = 0 } }

  const [fromText, setFromText] = useState('')
  const [toText, setToText] = useState('')
  const [rangeError, setRangeError] = useState('')
  const applyRange = (ev: FormEvent) => {
    ev.preventDefault()
    const f = Number(fromText), t = Number(toText)
    if (!Number.isInteger(f) || !Number.isInteger(t) || f === 0 || t === 0 || fromText.trim() === '' || toText.trim() === '') {
      setRangeError('年は 0 以外の整数で入力してください（紀元前はマイナス。例：-500 は紀元前500年）'); return
    }
    if (f < MIN_YEAR || t > MAX_YEAR) { setRangeError(`年は ${MIN_YEAR} 〜 ${MAX_YEAR} の範囲で入力してください`); return }
    const a = inputYearToAstro(f), b = inputYearToAstro(t) + 1
    if (a >= b) { setRangeError('開始の年は終了の年より前にしてください'); return }
    setRangeError('')
    setView('chart')
    const d: [number, number] = dataDomain ? [Math.min(dataDomain[0], a), Math.max(dataDomain[1], b)] : [a, b]
    const next = Math.min(MAX_PX_PER_YEAR, containerWidth() / (b - a))
    setRange([a, b])
    setPxPerYear(next)
    pendingScroll.current = (a - d[0]) * next
  }

  const setCompare = (list: string[]) => {
    const p = new URLSearchParams(search)
    if (list.length) p.set('with', list.join(',')); else p.delete('with')
    setSearch(p, { replace: true })
  }
  useEffect(() => { setSelected(undefined); setRange(undefined); setPxPerYear(undefined) }, [lang, title])

  if (detail.isPending) return <div className="mx-auto max-w-3xl px-3 py-8"><SkeletonLines lines={6} /></div>
  if (detail.isError) return <div className="mx-auto max-w-3xl px-3 py-8"><ErrorState error={detail.error} onRetry={() => detail.refetch()} /></div>
  if (!entity) {
    return <div className="mx-auto max-w-3xl px-3 py-8"><div className="panel"><EmptyState title={`「${title}」という記事は見つかりませんでした`} /></div></div>
  }

  const loading = results.some((r) => r.isPending)
  const listEvents = rows
    .flatMap((r) => r.events.map((e) => ({ e, row: r.title })))
    .sort((a, b) => eventSpan(a.e)[0] - eventSpan(b.e)[0])

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-3 sm:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <CalendarRange size={22} className="text-brand-600" aria-hidden="true" /> 「{entityTitle}」の年表
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">ウィキデータに登録された日付から作成しています。出来事 {allEvents.length} 件</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link to={entityPath(lang, entityTitle)} className="btn-outline !min-h-9">詳細</Link>
          <Link to={graphPath(lang, entityTitle)} className="btn-outline !min-h-9"><Network size={15} aria-hidden="true" /> 相関図</Link>
          <PrintButton compact />
        </div>
      </div>

      {!mainQid ? (
        <div className="panel p-4 text-sm text-slate-500">ウィキデータの項目がないため、日付は未取得です。</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
          <section className="min-w-0 space-y-3" aria-label="年表">
            {/* 操作 */}
            <div className="panel no-print flex flex-wrap items-end gap-x-4 gap-y-2 p-3">
              <div className="flex rounded-lg border border-slate-200 p-0.5 dark:border-white/10" role="group" aria-label="表示方法">
                <button type="button" aria-pressed={view === 'chart'} onClick={() => setView('chart')}
                  className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${view === 'chart' ? 'bg-brand-600 font-bold text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                  <CalendarRange size={15} aria-hidden="true" /> 年表
                </button>
                <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}
                  className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${view === 'list' ? 'bg-brand-600 font-bold text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                  <List size={15} aria-hidden="true" /> 一覧
                </button>
              </div>
              {view === 'chart' && (
                <div className="flex gap-1" role="toolbar" aria-label="年表の拡大・縮小">
                  <button type="button" className="btn-outline !min-h-9 !px-2.5" onClick={() => zoom(1.6)} aria-label="拡大" title="拡大（Ctrl＋ホイールでも操作できます）"><Plus size={16} /></button>
                  <button type="button" className="btn-outline !min-h-9 !px-2.5" onClick={() => zoom(1 / 1.6)} aria-label="縮小" title="縮小"><Minus size={16} /></button>
                  <button type="button" className="btn-outline !min-h-9 !px-2.5" onClick={fitAll} aria-label="全体を表示" title="全体を表示"><Scan size={16} /></button>
                </div>
              )}
              <form className="flex flex-wrap items-end gap-1.5" onSubmit={applyRange} aria-label="年代を指定">
                <label className="text-xs">
                  <span className="mb-0.5 block text-slate-500 dark:text-slate-400">開始の年</span>
                  <input type="number" inputMode="numeric" value={fromText} onChange={(e) => setFromText(e.target.value)} placeholder="例 1500"
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-[#0f1830]" />
                </label>
                <span className="pb-2 text-slate-500 dark:text-slate-400">〜</span>
                <label className="text-xs">
                  <span className="mb-0.5 block text-slate-500 dark:text-slate-400">終了の年</span>
                  <input type="number" inputMode="numeric" value={toText} onChange={(e) => setToText(e.target.value)} placeholder="例 1650"
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-[#0f1830]" />
                </label>
                <button type="submit" className="btn-outline !min-h-9">年代を表示</button>
              </form>
              <p className="w-full text-[11px] text-slate-500 dark:text-slate-400">紀元前はマイナスで入力します（例：-500 は紀元前500年）。{range && `表示中：${yearText(range[0])}〜${yearText(range[1] - 1)}`}</p>
              {rangeError && <p className="w-full text-xs text-rose-600" role="alert">{rangeError}</p>}
            </div>

            {loading && <p className="flex items-center gap-2 text-sm text-slate-500" role="status"><Loader2 size={15} className="animate-spin" aria-hidden="true" /> 日付を取得しています…</p>}
            {results.map((r, i) => r.isError && (
              <ErrorState key={qids[i]} compact error={r.error} onRetry={() => r.refetch()} />
            ))}

            {!loading && allEvents.length === 0 && (
              <div className="panel p-4 text-sm text-slate-500">日付が登録された出来事はありません。</div>
            )}

            {view === 'chart' && domain && (
              <div className="panel p-2 print:hidden">
                <TimelineChart ref={chartRef} rows={rows} domain={domain} pxPerYear={px}
                  selectedId={selected?.e.id} onSelect={(e) => setSelected({ e, row: rows.find((r) => r.events.includes(e))?.title ?? '' })} />
              </div>
            )}
            {/* 印刷では横に長い年表の代わりに、日付順の一覧を出す */}
            {view === 'chart' && listEvents.length > 0 && (
              <ol className="print-only panel divide-y divide-slate-100 text-sm">
                {listEvents.map(({ e, row }) => (
                  <li key={`${row}-${e.id}`} className="flex items-start gap-3 px-3 py-1.5">
                    <span className="w-52 shrink-0 text-xs tabular-nums text-slate-600">{eventDateText(e)}</span>
                    <span className="min-w-0 flex-1">{eventTitle(e)}{rows.length > 1 && <span className="ml-2 text-[11px] text-slate-500">{row}</span>}</span>
                  </li>
                ))}
              </ol>
            )}
            {view === 'list' && listEvents.length > 0 && (
              <ol className="panel divide-y divide-slate-100 dark:divide-white/5">
                {listEvents.map(({ e, row }) => (
                  <li key={`${row}-${e.id}`}>
                    <button type="button" onClick={() => setSelected({ e, row })} aria-pressed={selected?.e.id === e.id}
                      className={`flex w-full items-start gap-3 px-3 py-2 text-left text-sm ${selected?.e.id === e.id ? 'bg-amber-50 dark:bg-amber-400/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TIMELINE_KINDS[e.kind].color }} aria-hidden="true" />
                      <span className="w-40 shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400 sm:w-52">{eventDateText(e)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{eventTitle(e)}</span>
                        {rows.length > 1 && <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">{row}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              年までしか分からない日付はその1年の幅、「年代」「世紀」までのものはその幅の帯で表示し、月日は補っていません。
期間の一方の日付しかない関係は「（開始）」「（終了）」と表示し、もう一方を推測しません。
              {isMobile && view === 'chart' && ' 年表は横にスクロールできます。'}
            </p>
          </section>

          <aside className="min-w-0 space-y-4" aria-label="出来事の詳細と絞り込み">
            {selected && <EventPanel event={selected.e} rowTitle={selected.row} lang={lang} onClose={() => setSelected(undefined)} />}

            <section className="panel p-3">
              <h2 className="panel-title mb-2 px-1">比べる項目（最大{MAX_ROWS}件）</h2>
              <ul className="mb-2 space-y-1 px-1 text-sm">
                {rows.map((r, i) => (
                  <li key={r.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{r.title}</span>
                    {results[i]?.isPending && <Loader2 size={13} className="animate-spin text-slate-500 dark:text-slate-400" aria-label="取得中" />}
                    {i > 0 && (
                      <button type="button" onClick={() => setCompare(compare.filter((q) => q !== r.id))} aria-label={`${r.title}を比較から外す`}
                        className="flex h-8 w-8 items-center justify-center rounded text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={15} /></button>
                    )}
                  </li>
                ))}
              </ul>
              {qids.length < MAX_ROWS && (
                <div className="no-print"><EntityInput label="項目を追加" lang={lang} placeholder="人物・企業・国などの名前" value={undefined}
                  onChange={(v) => { if (v && !qids.includes(v.qid)) setCompare([...compare, v.qid]) }} /></div>
              )}
            </section>

            {kindCounts.size > 0 && (
              <section className="panel p-3">
                <h2 className="panel-title mb-2 px-1">出来事の種類</h2>
                <ul className="grid grid-cols-2 gap-0.5 lg:grid-cols-1">
                  {TIMELINE_KIND_ORDER.filter((k) => kindCounts.has(k)).map((k) => (
                    <li key={k}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-brand-50 dark:hover:bg-brand-600/15">
                        <input type="checkbox" checked={!hidden.has(k)} className="h-4 w-4 accent-brand-600"
                          onChange={() => setHidden((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })} />
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: TIMELINE_KINDS[k].color }} aria-hidden="true" />
                        <span className="flex-1">{TIMELINE_KINDS[k].label}</span>
                        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{kindCounts.get(k)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {qids.map((qid, i) => {
              const d = results[i]?.data
              if (!d || (!d.undated.length && !d.warnings.length && !d.worksTruncated && !d.participationsTruncated)) return null
              return (
                <section key={qid} className="panel p-3 text-sm">
                  <h2 className="panel-title mb-1 px-1">{rows[i]?.title}：日付未取得など</h2>
                  {d.warnings.map((w) => (
                    <p key={w} className="flex items-start gap-1.5 px-1 text-xs text-amber-700 dark:text-amber-300"><Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />{w}</p>
                  ))}
                  {d.worksTruncated && <p className="px-1 text-xs text-slate-500">主な作品が多いため、最初の{WORK_LIMIT}件だけ公開日を調べています。</p>}
                  {d.participationsTruncated && <p className="px-1 text-xs text-slate-500">参加した戦い・出来事が多いため、最初の{PARTICIPATION_LIMIT}件だけ日付を調べています。</p>}
                  {d.undated.length > 0 && <UndatedList items={d.undated} lang={lang} />}
                </section>
              )
            })}

            <p className="px-1 text-[11px] text-slate-500 dark:text-slate-400">
              出典：<a className="link" href={wikidataUrl(mainQid)} target="_blank" rel="noopener noreferrer">ウィキデータ</a>（CC0）。非推奨ランクの値は使っていません。
            </p>
          </aside>
        </div>
      )}
    </div>
  )
}

/**
 * 日付が登録されていない関係。種類ごとにまとめ、相手側の項目の説明文（例: 徳川家康の側室）を
 * そのまま添える。ウィキペディアの記事があれば記事へ、なければウィキデータへリンクする。
 */
function UndatedList({ items, lang }: { items: UndatedItem[]; lang: WikiLang }) {
  const groups = new Map<string, UndatedItem[]>()
  for (const u of items) groups.set(u.label, [...(groups.get(u.label) ?? []), u])
  return (
    <details className="px-1">
      <summary className="cursor-pointer text-xs text-slate-600 dark:text-slate-300">日付が登録されていない関係（{items.length}件・年表には表示していません）</summary>
      <div className="mt-1 max-h-80 space-y-2 overflow-y-auto">
        {[...groups].map(([label, list]) => (
          <div key={label}>
            <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}（{list.length}）</h3>
            {label === '配偶者' && <p className="text-[11px] text-slate-500 dark:text-slate-400">ウィキデータでは側室なども配偶者として登録されていることがあります。説明は相手側の項目に登録された文です。</p>}
            <ul className="mt-0.5 space-y-1 text-xs">
              {list.map((u, j) => {
                const o = u.other
                if (!o) return <li key={j}>{label}</li>
                const name = o.title ?? o.label ?? o.qid
                return (
                  <li key={j} className="leading-snug">
                    {o.title ? (
                      <>
                        <Link className="link font-medium" to={entityPath(lang, o.title)}>{name}</Link>
                        <a className="link ml-1.5 inline-flex items-center gap-0.5 text-[11px]" href={wikipediaPageUrl(lang, o.title)} target="_blank" rel="noopener noreferrer">
                          ウィキペディア <ExternalLink size={9} aria-hidden="true" />
                        </a>
                      </>
                    ) : (
                      <a className="link inline-flex items-center gap-0.5 font-medium" href={wikidataUrl(o.qid)} target="_blank" rel="noopener noreferrer"
                        title={`${lang === 'ja' ? '日本語版' : '英語版'}ウィキペディアに記事がないため、ウィキデータを開きます`}>
                        {name}（ウィキデータ） <ExternalLink size={9} aria-hidden="true" />
                      </a>
                    )}
                    {o.description && <span className="block text-[11px] text-slate-500 dark:text-slate-400">{o.description}</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </details>
  )
}

const yearText = (astro: number) => {
  const y = astroToInputYear(astro)
  return y < 0 ? `紀元前${-y}年` : `${y}年`
}

function EventPanel({ event: e, rowTitle, lang, onClose }: { event: TimelineEvent; rowTitle: string; lang: WikiLang; onClose: () => void }) {
  return (
    <section className="panel overflow-hidden" aria-labelledby="event-h">
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 p-4 dark:border-white/5">
        <div className="min-w-0">
          <p className="mb-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: TIMELINE_KINDS[e.kind].color }} aria-hidden="true" />
            {TIMELINE_KINDS[e.kind].label}・{rowTitle}
          </p>
          <h2 id="event-h" className="text-lg font-bold leading-snug">{eventTitle(e)}</h2>
          <p className="text-sm">{eventDateText(e)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="出来事の選択を解除" className="rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
      </div>
      <div className="space-y-3 p-4 text-sm">
        <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
          <dt className="text-slate-500">{e.end ? '開始' : '日付'}</dt>
          <dd>{formatWikiTime(e.start)}（精度：{precisionLabel(e.start)}）</dd>
          {e.end && <><dt className="text-slate-500">終了</dt><dd>{formatWikiTime(e.end)}（精度：{precisionLabel(e.end)}）</dd></>}
          {e.partial === 'start-only' && <><dt className="text-slate-500">終了</dt><dd>未取得</dd></>}
          {e.partial === 'end-only' && <><dt className="text-slate-500">開始</dt><dd>未取得</dd></>}
          {e.via && (
            <>
              <dt className="text-slate-500">関係</dt>
              <dd>
                {e.via.pid === 'P710'
                  ? <>「{e.other?.title ?? e.other?.label ?? e.subject}」の項目に、参加者として登録（P710）</>
                  : <>この項目に登録（{e.via.pid === 'P607' ? '参加した戦争 P607' : '参加した出来事 P1344'}）</>}
                。日付はその出来事の項目に登録された値です。
              </dd>
            </>
          )}
          <dt className="text-slate-500">プロパティ</dt><dd>{e.pid}{e.via && '（日付）'}</dd>
          <dt className="text-slate-500">ランク</dt><dd>{e.rank === 'preferred' ? '推奨' : '通常'}</dd>
          <dt className="text-slate-500">出典</dt><dd>{e.referenceCount}件</dd>
        </dl>
        <a className="link inline-flex items-center gap-0.5 text-xs" href={eventStatementUrl(e)} target="_blank" rel="noopener noreferrer">
          ウィキデータで確認（{e.subject} / {e.pid}） <ExternalLink size={10} aria-hidden="true" />
        </a>
        {e.via && (
          <a className="link inline-flex items-center gap-0.5 text-xs" href={eventStatementUrl({ subject: e.via.subject, statementId: e.via.statementId, pid: e.via.pid })} target="_blank" rel="noopener noreferrer">
            関係の文を確認（{e.via.subject} / {e.via.pid}） <ExternalLink size={10} aria-hidden="true" />
          </a>
        )}
        {e.other && (
          e.other.title
            ? <Link to={entityPath(lang, e.other.title)} className="btn-outline w-full">「{e.other.title}」の詳細 <ArrowRight size={15} aria-hidden="true" /></Link>
            : <a href={wikidataUrl(e.other.qid)} target="_blank" rel="noopener noreferrer" className="btn-outline w-full">{e.other.label ?? e.other.qid}（ウィキデータ） <ExternalLink size={14} aria-hidden="true" /></a>
        )}
      </div>
    </section>
  )
}
