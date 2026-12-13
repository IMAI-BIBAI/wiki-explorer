import { AlertTriangle, BarChart3, ExternalLink, FileSpreadsheet, GitCompareArrows, Info, Loader2, Trophy, X } from 'lucide-react'
import type { ChartConfiguration } from 'chart.js'
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  comparability, comparableUnit, propLabel, unifiedQuantity, type CompareCell, type CompareProp, type QuantityValue,
} from '../adapters/compare'
import { entityPath, rankingPath } from '../app/paths'
import { SourceBadge } from '../components/ui/SourceBadge'
import { ErrorState, SkeletonLines } from '../components/ui/States'
import { SOURCES } from '../config/sources'
import { seriesColor, type ChartTheme } from '../config/chartPalette'
import { barConfig, formatAmount, lineConfig, pieConfig, type BarDatum } from '../features/charts/configs'
import { EntityInput } from '../features/query/EntityInput'
import { PrintButton } from '../components/ui/PrintButton'
import { compareTable } from '../features/export/csvTables'
import { useComparison, useWorldBankRows } from '../hooks/queries'
import { downloadCsv } from '../utils/csv'
import { dateStamp } from '../utils/download'
import { useApplyTheme, useDocumentTitle } from '../hooks/useUi'
import type { CompareItem, CompareRow } from '../services/providers/compare'
import { isQid, wikidataUrl } from '../services/wikidata/wikidata'
import { COMPARE_MAX, compareStore, settingsStore, useStore } from '../storage/localStore'
import type { WikiLang } from '../types/models'
import { formatFetchedAt, formatWikiTime } from '../utils/date'

// Chart.js は大きいので、グラフを表示するときに読み込む
const ChartCanvas = lazy(() => import('../features/charts/ChartCanvas'))

type ChartKind = 'bar' | 'line' | 'pie' | 'ranking'
const CHART_KINDS: Array<{ id: ChartKind; label: string }> = [
  { id: 'bar', label: '棒グラフ' },
  { id: 'line', label: '推移（折れ線）' },
  { id: 'pie', label: '円グラフ' },
  { id: 'ranking', label: 'ランキング' },
]

const nameOf = (it: CompareItem) => it.title ?? it.label ?? it.qid

export default function ComparePage() {
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const stored = useStore(compareStore)
  const settings = useStore(settingsStore)
  const lang: WikiLang = search.get('lang') === 'en' ? 'en' : search.get('lang') === 'ja' ? 'ja' : settings.searchLang
  const fromUrl = (search.get('items') ?? '').split(',').filter(isQid)
  // URL に対象があればそれを使い（共有されたリンク）、なければブラウザに保存した対象を使う
  const qids = [...new Set(fromUrl.length ? fromUrl : stored.map((s) => s.qid))].slice(0, COMPARE_MAX)
  useDocumentTitle('比較')

  // URL とブラウザの保存内容をそろえる
  const setQids = (list: string[], labels: Record<string, string> = {}) => {
    const next = [...new Set(list)].slice(0, COMPARE_MAX)
    // 共有しやすいよう、QID の区切りのカンマは符号化しない（QID は英数字だけなので安全）
    const langParam = search.get('lang')
    const params = [next.length ? `items=${next.join(',')}` : '', langParam === 'ja' || langParam === 'en' ? `lang=${langParam}` : ''].filter(Boolean).join('&')
    navigate(`/compare${params ? `?${params}` : ''}`, { replace: true })
    const known = new Map(stored.map((s) => [s.qid, s.label]))
    compareStore.write(next.map((q) => ({ qid: q, label: labels[q] ?? known.get(q) ?? q })))
  }
  useEffect(() => {
    if (fromUrl.length && fromUrl.join(',') !== stored.map((s) => s.qid).join(',')) {
      const known = new Map(stored.map((s) => [s.qid, s.label]))
      compareStore.write(fromUrl.slice(0, COMPARE_MAX).map((q) => ({ qid: q, label: known.get(q) ?? q })))
    }
  // URL の対象が変わったときだけ
  }, [search.get('items')])

  const q = useComparison(qids, lang)
  const data = q.data
  const items = data?.items ?? []
  // 世界銀行の行（ウィキデータの国コードがある対象だけ。届いたら表とグラフに追加する）
  const wb = useWorldBankRows(data?.iso3s)
  const rows = useMemo(() => [...(data?.rows ?? []), ...(wb.data?.rows ?? [])], [data, wb.data])
  const wbCountries = data?.iso3s.some((c) => !!c) ?? false
  // 色は対象の選んだ順番に固定する（取得できなかった対象があっても他の色を変えない）
  const colorIndex = (qid: string) => Math.max(0, qids.indexOf(qid))

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold"><GitCompareArrows size={22} className="text-brand-600" aria-hidden="true" /> 比較</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">2〜{COMPARE_MAX}件の対象を、ウィキデータの値（国は世界銀行の統計も）で比べます。値が登録されていないものは「未取得」と表示し、0 として扱いません。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={rankingPath()} className="btn-outline !min-h-9 text-sm"><Trophy size={15} aria-hidden="true" /> 国別・地域別のランキング</Link>
          {items.length > 0 && <PrintButton compact />}
        </div>
      </div>

      <Selector qids={qids} items={items} stored={stored} lang={lang} colorIndex={colorIndex}
        onAdd={(v) => setQids([...qids, v.qid], { [v.qid]: v.label })}
        onRemove={(qid) => setQids(qids.filter((x) => x !== qid))}
        onClear={() => setQids([])} />

      {qids.length === 0 && (
        <div className="panel p-6 text-center text-sm text-slate-500">
          比べたい対象を2件以上追加してください。詳細画面の「比較に追加」からも追加できます。
        </div>
      )}
      {qids.length === 1 && <p className="text-sm text-amber-700 dark:text-amber-300" role="status">比べるには、もう1件以上追加してください。</p>}

      {q.isPending && qids.length > 0 && <div className="panel p-4"><SkeletonLines lines={8} /></div>}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {data && data.missing.length > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-300">次の項目はウィキデータから取得できませんでした：{data.missing.join('、')}</p>
      )}
      {wbCountries && wb.isFetching && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400" role="status">
          <Loader2 size={12} className="animate-spin" aria-hidden="true" /> 世界銀行の統計を読み込んでいます（初回は20秒ほどかかることがあります）…
        </p>
      )}
      {wb.isError && (
        <p className="text-xs text-amber-700 dark:text-amber-300">世界銀行の統計を取得できませんでした。<button type="button" className="link" onClick={() => wb.refetch()}>再試行</button></p>
      )}
      {wb.data && wb.data.failed.length > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          次の国の世界銀行の統計を取得できませんでした：{wb.data.failed.join('、')}　<button type="button" className="link" onClick={() => wb.refetch()}>再試行</button>
        </p>
      )}

      {data && items.length > 0 && (
        <>
          <CompareTable rows={rows} items={items} lang={lang} colorIndex={colorIndex}
            onCsv={() => downloadCsv(`比較_${dateStamp()}.csv`, compareTable(items, rows, data.fetchedAt, !!wb.data?.rows.length))} />
          {items.length >= 2 && <ChartSection rows={rows} items={items} colorIndex={colorIndex} />}
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            出典：ウィキデータ（CC0）。推奨ランクの値を優先し、非推奨ランクの値は使っていません。数値は時点（基準年）が最も新しい値です。
            {!!wb.data?.rows.length && <>「世界銀行」の印がある行は、{SOURCES.worldbank.attribution.replace(/^出典：/, '')}。ウィキデータに登録された国コード（P298）で対応づけ、各国の最新の年の値を使っています。</>}
            取得日時：{formatFetchedAt(data.fetchedAt)}
            {q.isFetching && <Loader2 size={11} className="ml-1 inline animate-spin" aria-label="更新中" />}
          </p>
        </>
      )}
    </div>
  )
}

function Selector({ qids, items, stored, lang, colorIndex, onAdd, onRemove, onClear }: {
  qids: string[]
  items: CompareItem[]
  stored: Array<{ qid: string; label: string }>
  lang: WikiLang
  colorIndex: (qid: string) => number
  onAdd: (v: { qid: string; label: string }) => void
  onRemove: (qid: string) => void
  onClear: () => void
}) {
  const theme = useApplyTheme()
  const label = (qid: string) => {
    const it = items.find((i) => i.qid === qid)
    return it ? nameOf(it) : stored.find((s) => s.qid === qid)?.label ?? qid
  }
  return (
    <section className="panel p-3" aria-labelledby="sel-h">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 id="sel-h" className="panel-title">比べる対象（{qids.length}/{COMPARE_MAX}）</h2>
        {qids.length > 0 && <button type="button" className="link no-print text-xs" onClick={onClear}>すべて外す</button>}
      </div>
      <ul className="mb-2 flex flex-wrap gap-2 px-1">
        {qids.map((qid) => (
          <li key={qid} className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-2.5 pr-0.5 text-sm dark:border-white/10 dark:bg-white/5">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: seriesColor(theme, colorIndex(qid)) }} aria-hidden="true" />
            <span className="max-w-[16rem] truncate font-medium">{label(qid)}</span>
            <button type="button" onClick={() => onRemove(qid)} aria-label={`${label(qid)}を比較から外す`}
              className="no-print flex h-8 w-8 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={16} /></button>
          </li>
        ))}
      </ul>
      {qids.length < COMPARE_MAX
        ? <div className="no-print max-w-md"><EntityInput label="対象を追加" lang={lang} placeholder="人物・企業・国・都市・作品などの名前" value={undefined}
            onChange={(v) => { if (v && !qids.includes(v.qid)) onAdd(v) }} /></div>
        : <p className="no-print px-1 text-xs text-slate-500">比べられるのは最大{COMPARE_MAX}件です。追加するには、どれかを外してください。</p>}
    </section>
  )
}

function QuantityText({ v, prop }: { v: QuantityValue; prop: CompareProp }) {
  const u = unifiedQuantity(prop, v)
  return (
    <>
      <span className="tabular-nums">{formatAmount(u.amount, u.unit)}</span>
      {u.converted && (
        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
          登録値：<span className="tabular-nums">{formatAmount(v.amount, v.unitLabel ?? v.unitQid)}</span>
        </span>
      )}
      <span className="block text-[11px] text-slate-500 dark:text-slate-400">{v.pointInTime ? `${formatWikiTime(v.pointInTime)}時点` : '時点未登録'}</span>
    </>
  )
}

function CellView({ cell, prop }: { cell?: CompareCell; prop: CompareProp }) {
  if (!cell) return <span className="text-slate-500 dark:text-slate-400">未取得</span>
  switch (cell.kind) {
    case 'entity':
      return (
        <>
          {cell.items.map((x, i) => (
            <span key={x.qid}>{i > 0 && '、'}{x.label ?? x.qid}</span>
          ))}
          {cell.omitted > 0 && <span className="text-xs text-slate-500 dark:text-slate-400"> ほか{cell.omitted}件</span>}
        </>
      )
    case 'time':
      return <>{cell.times.map((t, i) => <span key={i} className="block">{formatWikiTime(t)}</span>)}</>
    case 'quantity':
      return <QuantityText v={cell.value} prop={prop} />
    case 'count':
      return (
        <details>
          <summary className="cursor-pointer">{cell.count}件</summary>
          <ul className="mt-1 max-h-40 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
            {cell.items.map((x) => <li key={x.qid}>{x.label ?? x.qid}</li>)}
          </ul>
        </details>
      )
  }
}

function CompareTable({ rows, items, lang, colorIndex, onCsv }: { rows: CompareRow[]; items: CompareItem[]; lang: WikiLang; colorIndex: (qid: string) => number; onCsv: () => void }) {
  const theme = useApplyTheme()
  return (
    <section className="panel overflow-hidden" aria-labelledby="table-h">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <h2 id="table-h" className="panel-title">比較表</h2>
        <button type="button" className="btn-outline !min-h-8 !px-2.5 text-xs no-print" onClick={onCsv}><FileSpreadsheet size={14} aria-hidden="true" /> CSV</button>
      </div>
      <div className="overflow-x-auto p-2">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-36 bg-white p-2 text-left text-xs font-bold text-slate-500 dark:bg-[#111a30]">項目</th>
              {items.map((it) => (
                <th key={it.qid} scope="col" className="min-w-40 border-l border-slate-100 p-2 text-left align-top dark:border-white/5">
                  <span className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: seriesColor(theme, colorIndex(it.qid)) }} aria-hidden="true" />
                    {it.title
                      ? <Link className="link font-bold" to={entityPath(lang, it.title)}>{nameOf(it)}</Link>
                      : <a className="link inline-flex items-center gap-0.5 font-bold" href={wikidataUrl(it.qid)} target="_blank" rel="noopener noreferrer">{nameOf(it)} <ExternalLink size={11} aria-hidden="true" /></a>}
                  </span>
                  {it.description && <span className="mt-0.5 block text-[11px] font-normal text-slate-500 dark:text-slate-400">{it.description}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.prop.pid} className="border-t border-slate-100 dark:border-white/5">
                <th scope="row" className="sticky left-0 z-10 bg-white p-2 text-left align-top dark:bg-[#111a30]">
                  <span className="block text-sm font-bold">{r.prop.label}</span>
                  {r.prop.source === 'worldbank' && <SourceBadge source="worldbank" className="my-0.5" />}
                  <span className="block text-xs font-normal leading-snug text-slate-500 dark:text-slate-400">{r.prop.definition}</span>
                </th>
                {r.cells.map((c, i) => (
                  <td key={items[i].qid} className="border-l border-slate-100 p-2 align-top dark:border-white/5">
                    <CellView cell={c} prop={r.prop} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function ChartSection({ rows, items, colorIndex }: { rows: CompareRow[]; items: CompareItem[]; colorIndex: (qid: string) => number }) {
  const theme: ChartTheme = useApplyTheme()
  const numeric = rows.filter((r) => r.prop.kind === 'quantity')
  const [pid, setPid] = useState<string>()
  const [kind, setKind] = useState<ChartKind>('bar')
  const row = numeric.find((r) => r.prop.pid === pid) ?? numeric[0]

  if (!row) {
    return (
      <section className="panel p-4 text-sm text-slate-500" aria-labelledby="chart-h">
        <h2 id="chart-h" className="panel-title mb-1">グラフ</h2>
        比べられる数値（人口・面積・売上高など）が、選んだ対象に登録されていません。
      </section>
    )
  }

  const values = row.cells.map((c) => (c?.kind === 'quantity' ? c.value : undefined))
  const comp = comparability(values)
  const unit = comparableUnit(row.prop, values.find((v) => v))
  const missing = items.filter((_, i) => !values[i]).map(nameOf)
  const data: BarDatum[] = items.flatMap((it, i) => {
    const v = values[i]
    if (!v || v.comparable === undefined) return []
    return [{ label: nameOf(it), value: v.comparable, color: seriesColor(theme, colorIndex(it.qid)), note: v.pointInTime ? `${formatWikiTime(v.pointInTime)}時点` : '時点未登録' }]
  })
  const ranked = [...data].sort((a, b) => b.value - a.value)

  const lineSeries = items.flatMap((it, i) => {
    const s = row.series?.[i]
    if (!s || s.key !== comp.key || s.points.length < 2) return []
    return [{ label: nameOf(it), color: seriesColor(theme, colorIndex(it.qid)), points: s.points.map((p) => ({ x: p.year, y: p.value })) }]
  })

  // PNG に書く注記（単位・基準年・未取得・出典）
  const pngLines = [
    `${row.prop.definition}${unit ? `（単位：${unit}）` : ''}`,
    ...(comp.ok && comp.mixedYears ? ['基準年が対象ごとに異なります：' + data.map((d) => `${d.label} ${d.note}`).join('、')] : []),
    ...(missing.length ? [`未取得（グラフに含めていません）：${missing.join('、')}`] : []),
    row.prop.source === 'worldbank' ? SOURCES.worldbank.attribution : `${SOURCES.wikidata.attribution}。推奨ランクの値のうち時点が最も新しい値`,
  ]

  let body: ReactNode
  if (!comp.ok) {
    body = <Notice>{comp.reason}</Notice>
  } else if (kind === 'line') {
    body = lineSeries.length
      ? <ChartBlock pngLines={pngLines} config={lineConfig(lineSeries, unit, theme)} label={`${propLabel(row.prop)}の推移`} height={340}
          table={<SeriesTable series={lineSeries} unit={unit} />}
          note="値が登録されていない年をはさむ区間は破線で表示しています（間の年の値は推測していません）。" />
      : <Notice>時点付きの値が2つ以上登録されている対象がないため、推移を表示できません。</Notice>
  } else if (kind === 'pie') {
    body = row.prop.additive
      ? <ChartBlock pngLines={pngLines} config={pieConfig(data, unit, theme)} label={`${propLabel(row.prop)}の割合`} height={300}
          table={<ValueTable data={data} unit={unit} share />}
          note={`割合は、選んだ対象のうち値のある${data.length}件の合計に占めるものです。`} />
      : <Notice>{propLabel(row.prop)}は足し合わせて意味のある量ではないため、円グラフにしません。</Notice>
  } else if (kind === 'ranking') {
    body = <ChartBlock pngLines={pngLines} config={barConfig(ranked, unit, theme, true)} label={`${propLabel(row.prop)}のランキング`} height={Math.max(160, ranked.length * 44 + 60)}
      table={<ValueTable data={ranked} unit={unit} rank />} />
  } else {
    body = <ChartBlock pngLines={pngLines} config={barConfig(data, unit, theme)} label={`${propLabel(row.prop)}の比較`} height={320} table={<ValueTable data={data} unit={unit} />} />
  }

  return (
    <section className="panel p-4" aria-labelledby="chart-h">
      <h2 id="chart-h" className="panel-title mb-3"><BarChart3 size={15} aria-hidden="true" /> グラフ<span className="print-only ml-1 font-normal">：{propLabel(row.prop)}（{CHART_KINDS.find((k) => k.id === kind)?.label}）</span></h2>
      {/* 操作は 1 行にまとめる */}
      <div className="no-print mb-3 flex flex-wrap items-end gap-3">
        <label className="text-xs">
          <span className="mb-0.5 block text-slate-500 dark:text-slate-400">数値の項目</span>
          <select value={row.prop.pid} onChange={(e) => setPid(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-white/15 dark:bg-[#0f1830]">
            {numeric.map((r) => <option key={r.prop.pid} value={r.prop.pid}>{propLabel(r.prop)}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap rounded-lg border border-slate-200 p-0.5 dark:border-white/10" role="group" aria-label="グラフの種類">
          {CHART_KINDS.map((k) => (
            <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}
              className={`rounded-md px-3 py-1.5 text-sm ${kind === k.id ? 'bg-brand-600 font-bold text-white' : 'text-slate-600 dark:text-slate-300'}`}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">{row.prop.definition}{unit && `（単位：${unit}）`}</p>
      {comp.ok && comp.mixedYears && kind !== 'line' && (
        <p className="mb-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-100" role="status">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          基準年が対象ごとに異なります。値にカーソルを合わせると、それぞれの時点を確認できます（表にも表示しています）。
        </p>
      )}
      {body}
      {missing.length > 0 && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">未取得（グラフに含めていません）：{missing.join('、')}</p>}
    </section>
  )
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-600 dark:bg-white/5 dark:text-slate-300"><Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{children}</p>
}

function ChartBlock({ config, label, height, table, note, pngLines }: { config: ChartConfiguration; label: string; height: number; table: ReactNode; note?: string; pngLines: string[] }) {
  const memo = useMemo(() => config, [JSON.stringify(config.data), label, height])
  return (
    <div>
      <Suspense fallback={<div className="animate-pulse rounded-lg bg-slate-100 dark:bg-white/5" style={{ height }} />}>
        <ChartCanvas config={memo} label={label} height={height} pngLines={[...(note ? [note] : []), ...pngLines]} />
      </Suspense>
      {note && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{note}</p>}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-slate-600 dark:text-slate-300">表で見る</summary>
        <div className="mt-1 overflow-x-auto">{table}</div>
      </details>
    </div>
  )
}

function ValueTable({ data, unit, share, rank }: { data: BarDatum[]; unit: string; share?: boolean; rank?: boolean }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  return (
    <table className="w-full text-xs">
      <thead><tr className="text-left text-slate-500">{rank && <th className="p-1">順位</th>}<th className="p-1">対象</th><th className="p-1 text-right">値</th>{share && <th className="p-1 text-right">割合</th>}<th className="p-1">基準年</th></tr></thead>
      <tbody>
        {data.map((d, i) => (
          <tr key={d.label} className="border-t border-slate-100 dark:border-white/5">
            {rank && <td className="p-1 tabular-nums">{i + 1}</td>}
            <td className="p-1">{d.label}</td>
            <td className="p-1 text-right tabular-nums">{formatAmount(d.value, unit)}</td>
            {share && <td className="p-1 text-right tabular-nums">{total > 0 ? ((d.value / total) * 100).toFixed(1) : '0'}%</td>}
            <td className="p-1">{d.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SeriesTable({ series, unit }: { series: Array<{ label: string; points: Array<{ x: number; y: number }> }>; unit: string }) {
  return (
    <table className="w-full text-xs">
      <thead><tr className="text-left text-slate-500"><th className="p-1">対象</th><th className="p-1">年</th><th className="p-1 text-right">値</th></tr></thead>
      <tbody>
        {series.flatMap((s) => s.points.map((p) => (
          <tr key={`${s.label}-${p.x}`} className="border-t border-slate-100 dark:border-white/5">
            <td className="p-1">{s.label}</td><td className="p-1 tabular-nums">{p.x}年</td><td className="p-1 text-right tabular-nums">{formatAmount(p.y, unit)}</td>
          </tr>
        )))}
      </tbody>
    </table>
  )
}
