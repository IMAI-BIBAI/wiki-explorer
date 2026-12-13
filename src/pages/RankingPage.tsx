import type { ChartConfiguration } from 'chart.js'
import { ExternalLink, FileSpreadsheet, GitCompareArrows, Loader2, Trophy } from 'lucide-react'
import { lazy, Suspense, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { comparePath, entityPath } from '../app/paths'
import { ErrorState } from '../components/ui/States'
import { seriesColor } from '../config/chartPalette'
import { RANKING_TEMPLATES, rankingTemplate } from '../config/rankingTemplates'
import { barConfig, formatAmount } from '../features/charts/configs'
import { rankingTable } from '../features/export/csvTables'
import { useRanking } from '../hooks/queries'
import { downloadCsv } from '../utils/csv'
import { dateStamp, safeFileName } from '../utils/download'
import { useApplyTheme, useDocumentTitle } from '../hooks/useUi'
import { wikidataUrl } from '../services/wikidata/wikidata'
import { COMPARE_MAX, settingsStore, useStore } from '../storage/localStore'
import { formatFetchedAt, formatWikiTime } from '../utils/date'

const ChartCanvas = lazy(() => import('../features/charts/ChartCanvas'))

/** 国別・地域別のランキング（要件 6.9）。テンプレートの SPARQL を実行して、値の大きい順に並べる */
export default function RankingPage() {
  const [search, setSearch] = useSearchParams()
  const settings = useStore(settingsStore)
  const lang = settings.searchLang
  const template = rankingTemplate(search.get('t'))
  const q = useRanking(template, lang)
  const theme = useApplyTheme()
  useDocumentTitle(template ? `ランキング：${template.label}` : 'ランキング')

  const rows = q.data?.rows ?? []
  const name = (r: { qid: string; title?: string; label?: string }) => r.title ?? r.label ?? r.qid
  // 1 系列なので色は 1 色（凡例なし。見出しが系列を表す）
  const config = useMemo<ChartConfiguration | undefined>(() => (template && rows.length
    ? barConfig(rows.map((r) => ({ label: name(r), value: r.value, color: seriesColor(theme, 0), note: r.pointInTime ? `${formatWikiTime(r.pointInTime)}時点` : '時点未登録' })), template.unitLabel, theme, true) as ChartConfiguration
    : undefined), [q.data, theme, template])

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 px-3 py-4 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold"><Trophy size={22} className="text-brand-600" aria-hidden="true" /> 国別・地域別のランキング</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">ウィキデータに登録された値を大きい順に並べます。値が登録されていない国・地域は含まれません。</p>
        </div>
        <Link to={comparePath()} className="btn-outline !min-h-9 text-sm"><GitCompareArrows size={15} aria-hidden="true" /> 選んだ対象を比較</Link>
      </div>

      <nav className="panel flex flex-wrap gap-2 p-3" aria-label="ランキングの種類">
        {RANKING_TEMPLATES.map((t) => (
          <button key={t.id} type="button" aria-pressed={template?.id === t.id}
            onClick={() => setSearch(new URLSearchParams({ t: t.id }))}
            className={`rounded-lg border px-3 py-2 text-sm ${template?.id === t.id ? 'border-brand-600 bg-brand-600 font-bold text-white' : 'border-slate-200 hover:border-brand-600 dark:border-white/10'}`}>
            {t.label}
          </button>
        ))}
      </nav>

      {!template && <div className="panel p-6 text-center text-sm text-slate-500">上からランキングの種類を選んでください。</div>}

      {template && (
        <section className="panel p-4" aria-labelledby="rank-h">
          <h2 id="rank-h" className="text-lg font-bold">{template.label}（上位{template.limit}件）</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{template.description}。単位：{template.unitLabel}</p>
          {q.isPending && <p className="flex items-center gap-2 py-8 text-sm text-slate-500" role="status"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> ウィキデータの検索サービスで集計しています…（時間がかかることがあります）</p>}
          {q.isError && <ErrorState compact error={q.error} onRetry={() => q.refetch()} />}
          {q.data && rows.length === 0 && <p className="text-sm text-slate-500">該当する値が見つかりませんでした。</p>}
          {config && (
            <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-100 dark:bg-white/5" />}>
              <ChartCanvas config={config} label={`${template.label}の横棒グラフ`} height={rows.length * 26 + 60}
                pngLines={[`${template.description}。単位：${template.unitLabel}`, '出典：ウィキデータ（CC0）。各国・地域の最新の時点の値で、基準年は国・地域ごとに異なります']} />
            </Suspense>
          )}
          {rows.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{template.label}の表</caption>
                <thead><tr className="text-left text-xs text-slate-500"><th className="p-1.5">順位</th><th className="p-1.5">名前</th><th className="p-1.5 text-right">値</th><th className="p-1.5">基準年</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.qid} className="border-t border-slate-100 dark:border-white/5">
                      <td className="p-1.5 tabular-nums">{i + 1}</td>
                      <td className="p-1.5">
                        {r.title
                          ? <Link className="link" to={entityPath(lang, r.title)}>{name(r)}</Link>
                          : <a className="link inline-flex items-center gap-0.5" href={wikidataUrl(r.qid)} target="_blank" rel="noopener noreferrer">{name(r)} <ExternalLink size={11} aria-hidden="true" /></a>}
                      </td>
                      <td className="p-1.5 text-right tabular-nums">{formatAmount(r.value, template.unitLabel)}</td>
                      <td className="p-1.5 text-xs text-slate-500 dark:text-slate-400">{r.pointInTime ? `${formatWikiTime(r.pointInTime)}時点` : '時点未登録'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <Link className="link" to={comparePath(rows.slice(0, COMPARE_MAX).map((r) => r.qid))}>上位{Math.min(COMPARE_MAX, rows.length)}件を比較する</Link>
                {q.data && (
                  <button type="button" className="btn-outline !min-h-8 !px-2.5 text-xs no-print"
                    onClick={() => downloadCsv(`${safeFileName(`ランキング_${template.label}`)}_${dateStamp()}.csv`, rankingTable(template, rows, lang, q.data.fetchedAt))}>
                    <FileSpreadsheet size={14} aria-hidden="true" /> CSV
                  </button>
                )}
              </p>
            </div>
          )}
          {q.data && (
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-slate-600 dark:text-slate-300">使用した SPARQL</summary>
              <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-50 p-2 text-[11px] dark:bg-white/5">{q.data.query}</pre>
              <a className="link inline-flex items-center gap-0.5" href={`https://query.wikidata.org/#${encodeURIComponent(q.data.query)}`} target="_blank" rel="noopener noreferrer">
                Query Service で開く <ExternalLink size={10} aria-hidden="true" />
              </a>
            </details>
          )}
          {q.data && (
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              出典：ウィキデータ（CC0）。各国・地域で最も推奨される値のうち、時点が最も新しい値を使っています。基準年は国・地域ごとに異なります。取得日時：{formatFetchedAt(q.data.fetchedAt)}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
