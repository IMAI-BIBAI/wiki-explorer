import {
  ArrowRight, CalendarRange, Crosshair, ExternalLink, EyeOff, ImageDown, Info, ListTree, Loader2, Map as MapIcon, Maximize, Minimize, Minus, Network, PenTool, Plus, RotateCcw, Scan, Shuffle, X,
} from 'lucide-react'
import { RELATION_GROUPS, RELATION_PROPS, relationGroup } from '../config/relations'
import { RelationPeriod, SourceList } from '../features/entity/RelationsSection'
import { edgeLabelFrom } from '../features/graph/graphModel'
import { wikidataUrl } from '../services/wikidata/wikidata'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { entityPath, isWikiLang, knowledgeMapPath, mapPath, timelinePath } from '../app/paths'
import { CategoryBadge } from '../components/ui/CategoryIcon'
import { EmptyState, ErrorState } from '../components/ui/States'
import { Thumb } from '../components/ui/Thumb'
import { CATEGORY_DISPLAY_ORDER, categoryHex, getCategory } from '../config/categories'
import { GRAPH_CONFIG, RELATION_LABELS } from '../config/graphConfig'
import { GraphCanvas, type GraphCanvasHandle } from '../features/graph/GraphCanvas'
import { useGraph } from '../features/graph/useGraph'
import { useApplyTheme, useDocumentTitle, useMediaQuery } from '../hooks/useUi'
import { dateStamp, safeFileName } from '../utils/download'
import { formatFetchedAt } from '../utils/date'
import type { CategoryId, GraphEdge, GraphNode, WikiLang, WikipediaRelation } from '../types/models'

type CatKey = CategoryId | 'unknown'
const RELATIONS = Object.keys(RELATION_LABELS) as WikipediaRelation[]
/** 関係の種類の絞り込みキー: ウィキペディアの関係の種類、またはウィキデータの関係のグループ（"wd:family" など） */
type RelKey = WikipediaRelation | `wd:${string}`
const relKey = (e: GraphEdge): RelKey => (e.kind === 'wikidata' ? `wd:${e.group ?? 'other'}` : e.relation ?? 'similar')

export default function GraphPage() {
  const params = useParams()
  const lang: WikiLang = isWikiLang(params.lang) ? params.lang : 'ja'
  const title = params.title ?? ''
  const navigate = useNavigate()
  const theme = useApplyTheme()
  const isMobile = useMediaQuery(GRAPH_CONFIG.mobileQuery)
  // 上限は画面を開いたときの端末で決める（途中で変えない）
  const [maxNodes] = useState(() => (window.matchMedia(GRAPH_CONFIG.mobileQuery).matches ? GRAPH_CONFIG.maxNodesMobile : GRAPH_CONFIG.maxNodesDesktop))
  const graph = useGraph(lang, title, maxNodes)
  const { state } = graph
  useDocumentTitle(`${title} の相関図`)

  const [selectedId, setSelectedIdRaw] = useState<string>()
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>()
  const setSelectedId = (id: string | undefined) => { setSelectedIdRaw(id); setSelectedEdgeId(undefined) }
  const [hiddenCats, setHiddenCats] = useState<Set<CatKey>>(new Set())
  const [hiddenRels, setHiddenRels] = useState<Set<RelKey>>(new Set())
  const [expandCount, setExpandCount] = useState<number>(GRAPH_CONFIG.expandCount)
  const [fullscreen, setFullscreen] = useState(false)
  const [creatingMap, setCreatingMap] = useState(false)
  const [pngStatus, setPngStatus] = useState<{ ok: boolean; text: string }>()
  const canvasRef = useRef<GraphCanvasHandle>(null)
  const frameRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setSelectedIdRaw(undefined); setSelectedEdgeId(undefined); setHiddenCats(new Set()); setHiddenRels(new Set()) }, [lang, title])
  useEffect(() => { if (!selectedId && !selectedEdgeId && state.rootId) setSelectedIdRaw(state.rootId) }, [state.rootId, selectedId, selectedEdgeId])

  const allNodes = useMemo(() => Object.values(state.nodes), [state.nodes])
  const allEdges = useMemo(() => Object.values(state.edges), [state.edges])
  const catKey = (n: GraphNode): CatKey => n.category ?? 'unknown'

  const visibleNodes = useMemo(
    () => allNodes.filter((n) => n.isRoot || (!n.hidden && !hiddenCats.has(catKey(n)))),
    [allNodes, hiddenCats],
  )
  const visibleEdges = useMemo(() => {
    const ids = new Set(visibleNodes.map((n) => n.id))
    return allEdges.filter((e) => !hiddenRels.has(relKey(e)) && ids.has(e.source) && ids.has(e.target))
  }, [allEdges, visibleNodes, hiddenRels])

  const catCounts = useMemo(() => {
    const m = new Map<CatKey, number>()
    for (const n of allNodes) if (!n.hidden) m.set(catKey(n), (m.get(catKey(n)) ?? 0) + 1)
    return m
  }, [allNodes])
  const relCounts = useMemo(() => {
    const m = new Map<RelKey, number>()
    for (const e of allEdges) m.set(relKey(e), (m.get(relKey(e)) ?? 0) + 1)
    return m
  }, [allEdges])

  const selected = selectedId ? state.nodes[selectedId] : undefined
  const selectedEdge = selectedEdgeId ? state.edges[selectedEdgeId] : undefined
  const hiddenCount = allNodes.filter((n) => n.hidden).length
  const maxDepthSeen = allNodes.reduce((d, n) => Math.max(d, n.depth), 0)

  // 全画面表示（対応していない環境では画面いっぱいに広げる）
  const toggleFullscreen = async () => {
    const el = frameRef.current
    if (!el) return
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    else if (el.requestFullscreen) await el.requestFullscreen().catch(() => setFullscreen((f) => !f))
    else setFullscreen((f) => !f)
  }
  useEffect(() => {
    const on = () => { setFullscreen(!!document.fullscreenElement); setTimeout(() => canvasRef.current?.resize(), 60) }
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  useEffect(() => { setTimeout(() => canvasRef.current?.resize(), 60) }, [fullscreen])

  const toggle = <T,>(set: Set<T>, v: T) => { const s = new Set(set); if (s.has(v)) s.delete(v); else s.add(v); return s }

  if (state.status === 'notfound') {
    return (
      <div className="mx-auto max-w-3xl px-3 py-8">
        <div className="panel"><EmptyState title={`「${title}」という記事は見つかりませんでした`} /></div>
      </div>
    )
  }
  if (state.status === 'error') {
    return <div className="mx-auto max-w-3xl px-3 py-8"><ErrorState error={state.error} onRetry={graph.reload} /></div>
  }

  const rootNode = state.rootId ? state.nodes[state.rootId] : undefined

  return (
    <div className="mx-auto max-w-[1700px] px-3 py-3 sm:px-5">
      {/* 見出しと全体の操作 */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Network size={22} className="text-brand-600" aria-hidden="true" />
            「{rootNode?.title ?? title}」の相関図
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ノード {allNodes.length} / 上限 {maxNodes}・表示中 {visibleNodes.length}・最大 {GRAPH_CONFIG.maxDepth} 階層（現在 {maxDepthSeen} 階層）・{lang === 'ja' ? '日本語版' : '英語版'}ウィキペディア
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">展開件数</span>
            <select value={expandCount} onChange={(e) => setExpandCount(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#0f1830]">
              {GRAPH_CONFIG.expandCountOptions.map((n) => <option key={n} value={n}>{n}件</option>)}
            </select>
          </label>
          {hiddenCount > 0 && (
            <button type="button" className="btn-outline !min-h-9" onClick={graph.unhideAll}>
              <RotateCcw size={15} aria-hidden="true" /> 非表示 {hiddenCount} 件を戻す
            </button>
          )}
          {rootNode && (
            <Link to={entityPath(rootNode.lang, rootNode.title)} className="btn-outline !min-h-9">中心記事の詳細</Link>
          )}
          {rootNode?.qid && (
            <Link to={timelinePath(rootNode.lang, rootNode.title)} className="btn-outline !min-h-9"><CalendarRange size={15} aria-hidden="true" /> 年表</Link>
          )}
          {rootNode && state.status === 'ready' && state.expanding.length === 0 && (
            <Link
              to={mapPath(rootNode.lang, rootNode.title)}
              state={{ graphNodes: allNodes.filter((n) => n.qid && !n.hidden).map((n) => ({ qid: n.qid!, title: n.noArticle ? undefined : n.title, label: n.title })) }}
              className="btn-outline !min-h-9"
              title="相関図に表示中の項目のうち、座標がある項目を地図に表示します">
              <MapIcon size={15} aria-hidden="true" /> 表示中の項目を地図で見る
            </Link>
          )}
          {rootNode && state.status === 'ready' && state.expanding.length === 0 && (
            <button type="button" className="btn-outline !min-h-9" disabled={creatingMap}
              title="表示中の項目と関係線（位置もそのまま）を写して、編集できる知識マップを作ります"
              onClick={async () => {
                setCreatingMap(true)
                try {
                  const [{ mapFromGraph }, { saveMap }] = await Promise.all([import('../features/knowledge-map/model'), import('../storage/mapStore')])
                  const m = mapFromGraph(
                    `${rootNode.title} の知識マップ`,
                    visibleNodes.map((n) => ({ id: n.id, title: n.title, qid: n.qid, description: n.description, lang: n.lang, noArticle: n.noArticle })),
                    visibleEdges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label, kind: e.kind, pid: e.wikidata?.pid })),
                    canvasRef.current?.positions() ?? {},
                  )
                  await saveMap(m)
                  navigate(knowledgeMapPath(m.id))
                } catch (e) {
                  window.alert(`知識マップを作れませんでした：${(e as Error).message}`)
                } finally { setCreatingMap(false) }
              }}>
              {creatingMap ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <PenTool size={15} aria-hidden="true" />} 知識マップにする
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[250px_minmax(0,1fr)_340px]">
        {/* 相関図 */}
        <section className="min-w-0 lg:col-start-1 xl:col-start-2" aria-label="相関図">
          <div
            ref={frameRef}
            className={`panel relative overflow-hidden bg-[radial-gradient(circle,rgba(148,163,184,0.25)_1px,transparent_1px)] [background-size:22px_22px] ${
              fullscreen ? 'fixed inset-0 z-50 !rounded-none' : 'h-[62vh] min-h-[420px] lg:h-[calc(100dvh-170px)] lg:min-h-[520px]'
            }`}
          >
            <GraphCanvas
              ref={canvasRef}
              nodes={visibleNodes}
              edges={visibleEdges}
              selectedId={selectedId}
              selectedEdgeId={selectedEdgeId}
              expandingIds={state.expanding}
              layoutVersion={state.layoutVersion}
              theme={theme}
              onSelect={setSelectedId}
              onSelectEdge={(id) => { setSelectedEdgeId(id); setSelectedIdRaw(undefined) }}
              onExpand={(id) => graph.expand(id, expandCount)}
            />

            {/* 操作ボタン */}
            <div className="absolute right-3 top-3 flex flex-col gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md dark:border-white/10 dark:bg-[#111a30]/95" role="toolbar" aria-label="相関図の操作">
              <ToolButton label="拡大" onClick={() => canvasRef.current?.zoomIn()}><Plus size={18} /></ToolButton>
              <ToolButton label="縮小" onClick={() => canvasRef.current?.zoomOut()}><Minus size={18} /></ToolButton>
              <ToolButton label="全体を表示" onClick={() => canvasRef.current?.fit()}><Scan size={18} /></ToolButton>
              <ToolButton label="自動レイアウト" onClick={() => canvasRef.current?.relayout()}><Shuffle size={18} /></ToolButton>
              <ToolButton label={fullscreen ? '全画面を終了' : '全画面表示'} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}</ToolButton>
              <ToolButton label="PNG 画像で保存（出典・画像クレジット付き）" onClick={async () => {
                const cy = canvasRef.current?.core()
                if (!cy || !cy.nodes().length) return
                setPngStatus({ ok: true, text: '画像を作っています…' })
                try {
                  const { downloadCytoscapePng } = await import('../features/export/png')
                  const name = rootNode?.title ?? title
                  const r = await downloadCytoscapePng(cy, `${safeFileName(`相関図_${name}`)}_${dateStamp()}.png`, {
                    title: `相関図：${name}（${visibleNodes.length} 項目・${visibleEdges.length} 本）`,
                    lines: [
                      '実線＝ウィキデータに登録された関係（矢印は主語→目的語）。破線＝ウィキペディアの記事リンク・類似記事で、確定した関係ではありません。',
                      `出典：ウィキペディア（CC BY-SA 4.0）・ウィキデータ（CC0）。書き出し日時：${formatFetchedAt(new Date().toISOString())}`,
                    ],
                    credits: visibleNodes.filter((n) => n.image).map((n) => `${n.title}：${n.image!.artist ?? '作者不明'}／${n.image!.licenseName}／${n.image!.sourceUrl}`),
                  }, theme)
                  setPngStatus(r.usedFallback
                    ? { ok: true, text: '保存しました。外部の画像を含められなかったため、画像の代わりにカテゴリーの色で表示しています' }
                    : { ok: true, text: '保存しました' })
                } catch (e) {
                  setPngStatus({ ok: false, text: `画像を作れませんでした：${(e as Error).message}` })
                }
                setTimeout(() => setPngStatus(undefined), 6000)
              }}><ImageDown size={18} /></ToolButton>
            </div>
            {pngStatus && (
              <p role="status" className={`absolute right-16 top-3 max-w-xs rounded-lg px-3 py-2 text-xs shadow-md ${pngStatus.ok ? 'bg-white text-slate-700 dark:bg-[#111a30] dark:text-slate-200' : 'bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-200'}`}>
                {pngStatus.text}
              </p>
            )}

            {/* 凡例（ノードに重ならないよう折りたためる） */}
            <details className="group absolute bottom-3 left-3 max-w-[calc(100%-24px)] rounded-lg border border-slate-200 bg-white/95 text-[11px] leading-relaxed text-slate-600 shadow-sm dark:border-white/10 dark:bg-[#111a30]/95 dark:text-slate-300">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-1.5 font-bold [&::-webkit-details-marker]:hidden">
                <Info size={13} aria-hidden="true" /> 凡例・操作方法 <span className="text-slate-500 dark:text-slate-400 group-open:hidden">▸</span><span className="hidden text-slate-500 dark:text-slate-400 group-open:inline">▾</span>
              </summary>
              <div className="px-3 pb-2">
                <p className="flex items-center gap-2"><LineSample kind="solid" arrow /> ウィキデータの関係（実線・色は関係の種類）。矢印の先が線の名前にあたる項目（例：A →父→ B は「A の父は B」）</p>
                <p className="flex items-center gap-2"><LineSample kind="dashed" /> ウィキペディアの記事リンク・類似（関係の種類は示しません）</p>
                <p className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full border-2 border-amber-500" aria-hidden="true" /> 中心の記事（オレンジの枠）</p>
                <p className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full border-[3px] border-double border-slate-500" aria-hidden="true" /> 表示中の言語の記事がない項目（ウィキデータのみ）</p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">{isMobile ? 'タップで選択（線も選べます）・ダブルタップで展開・ピンチで拡大' : 'クリックで選択（線も選べます）・ダブルクリックで展開・ホイールで拡大'}</p>
              </div>
            </details>

            {state.status === 'loading' && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-black/30">
                <p className="flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm shadow dark:bg-[#111a30]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> 相関図を作成しています…</p>
              </div>
            )}
            {state.expanding.length > 0 && state.status === 'ready' && (
              <p className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-full bg-brand-600 px-4 py-1.5 text-sm font-medium text-white shadow-lg" role="status">
                <Loader2 size={15} className="animate-spin" aria-hidden="true" /> 関連項目を取得中…
              </p>
            )}
            {state.expanding.length === 0 && state.incomingLoading.length > 0 && state.status === 'ready' && (
              <p className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white/95 px-4 py-1.5 text-xs text-slate-600 shadow dark:bg-[#111a30]/95 dark:text-slate-300" role="status">
                <Loader2 size={13} className="animate-spin" aria-hidden="true" /> 他の項目からの関係（ウィキデータ）を取得中…
              </p>
            )}
            {(!!state.notice || state.expandError !== undefined) && (
              <div className="absolute inset-x-3 top-14 mx-auto max-w-lg" role="status">
                {state.expandError !== undefined
                  ? <ErrorState compact error={state.expandError} />
                  : (
                    <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 shadow dark:border-amber-400/30 dark:bg-[#2a2410] dark:text-amber-100">
                      <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span className="flex-1">{state.notice}</span>
                      <button type="button" onClick={graph.clearNotice} aria-label="閉じる"><X size={16} /></button>
                    </p>
                  )}
              </div>
            )}
          </div>
        </section>

        {/* 選択中のノード */}
        <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-start-1 xl:col-start-3" aria-label="選択中のノード">
          {selectedEdge && (
            <EdgePanel
              edge={selectedEdge}
              nodes={state.nodes}
              onClose={() => { setSelectedEdgeId(undefined); setSelectedIdRaw(state.rootId) }}
              onSelect={(id) => { setSelectedId(id); canvasRef.current?.focus(id) }}
            />
          )}
          {selectedEdge ? null : selected ? (
            <NodePanel
              node={selected}
              edges={allEdges.filter((e) => e.source === selected.id || e.target === selected.id)}
              nodes={state.nodes}
              expanding={state.expanding.includes(selected.id)}
              expandCount={expandCount}
              onExpand={() => graph.expand(selected.id, expandCount)}
              onHide={() => { graph.hide(selected.id); setSelectedId(state.rootId) }}
              onRecenter={() => navigate(`/graph/${selected.lang}/${encodeURIComponent(selected.title)}`)}
              onSelect={(id) => { setSelectedId(id); canvasRef.current?.focus(id) }}
            />
          ) : (
            <div className="panel p-4 text-sm text-slate-500">ノードを選択すると詳細が表示されます。</div>
          )}
          <Credits nodes={allNodes} />
        </aside>

        {/* 絞り込み・ノード一覧 */}
        <aside className="min-w-0 space-y-4 lg:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-1" aria-label="絞り込みとノード一覧">
          <section className="panel p-3">
            <h2 className="panel-title mb-2 px-1">カテゴリー</h2>
            <ul className="grid grid-cols-2 gap-0.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-1">
              {[...CATEGORY_DISPLAY_ORDER, 'unknown' as const].filter((c) => catCounts.has(c)).map((c) => (
                <li key={c}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-brand-50 dark:hover:bg-brand-600/15">
                    <input type="checkbox" checked={!hiddenCats.has(c)} onChange={() => setHiddenCats((s) => toggle(s, c))} className="h-4 w-4 accent-brand-600" />
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: categoryHex(c === 'unknown' ? undefined : c) }} aria-hidden="true" />
                    <span className="flex-1">{c === 'unknown' ? '未判定' : getCategory(c).label}</span>
                    <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{catCounts.get(c)}</span>
                  </label>
                </li>
              ))}
            </ul>
            {state.enriching > 0 && (
              <p className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-slate-500"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> カテゴリーと画像を取得中…</p>
            )}
            {state.enrichFailed && state.enriching === 0 && (
              <p className="mt-1 px-1 text-[11px] text-amber-700 dark:text-amber-300">
                一部のカテゴリー・画像を取得できませんでした（提供元の混雑など）。
                <button type="button" className="link" onClick={graph.retryEnrich}>再取得</button>
              </p>
            )}
          </section>

          <section className="panel p-3">
            <h2 className="panel-title mb-2 px-1">関係の種類</h2>
            <p className="px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">ウィキデータの関係（実線）</p>
            <ul className="mb-2 grid gap-0.5 sm:grid-cols-2 xl:grid-cols-1">
              {RELATION_GROUPS.map((g) => {
                const k: RelKey = `wd:${g.id}`
                return (
                  <li key={k}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-brand-50 dark:hover:bg-brand-600/15">
                      <input type="checkbox" checked={!hiddenRels.has(k)} onChange={() => setHiddenRels((s) => toggle(s, k))} className="h-4 w-4 accent-brand-600" />
                      <LineSample kind="solid" color={g.color} />
                      <span className="flex-1">{g.label}</span>
                      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{relCounts.get(k) ?? 0}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
            <p className="px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">ウィキペディアの記事リンク（破線）</p>
            <ul className="grid gap-0.5 sm:grid-cols-2 xl:grid-cols-1">
              {RELATIONS.map((r) => (
                <li key={r}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-brand-50 dark:hover:bg-brand-600/15" title={RELATION_LABELS[r].description}>
                    <input type="checkbox" checked={!hiddenRels.has(r)} onChange={() => setHiddenRels((s) => toggle(s, r))} className="h-4 w-4 accent-brand-600" />
                    <LineSample kind="dashed" strong={r === 'mutual-link'} faint={r === 'similar'} />
                    <span className="flex-1">{RELATION_LABELS[r].label}</span>
                    <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{relCounts.get(r) ?? 0}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <NodeList nodes={visibleNodes} selectedId={selectedId} onSelect={(id) => { setSelectedId(id); canvasRef.current?.focus(id) }} />
        </aside>
      </div>
    </div>
  )
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-brand-600 hover:text-white dark:text-slate-300">
      {children}
    </button>
  )
}

function LineSample({ kind, strong, faint, color, arrow }: { kind: 'dashed' | 'solid' | 'dotted'; strong?: boolean; faint?: boolean; color?: string; arrow?: boolean }) {
  const stroke = color ?? (strong ? '#3b82f6' : kind === 'solid' ? '#475569' : '#94a3b8')
  return (
    <svg width="28" height="8" aria-hidden="true" className="shrink-0">
      <line x1="0" y1="4" x2={arrow ? 22 : 28} y2="4" stroke={stroke} strokeWidth={strong || kind === 'solid' ? 2.6 : 1.8}
        strokeDasharray={kind === 'dashed' ? '6 3' : kind === 'dotted' ? '1.5 3' : undefined} opacity={faint ? 0.55 : 1} />
      {arrow && <path d="M21 0 L28 4 L21 8 Z" fill={stroke} />}
    </svg>
  )
}

/** 選択した関係線の詳細（ウィキデータの関係は出典・ランク・期間も表示する） */
function EdgePanel({ edge: e, nodes, onClose, onSelect }: {
  edge: GraphEdge
  nodes: Record<string, GraphNode>
  onClose: () => void
  onSelect: (id: string) => void
}) {
  const a = nodes[e.source]
  const b = nodes[e.target]
  if (!a || !b) return null
  const r = e.wikidata
  const prop = r ? RELATION_PROPS.get(r.pid) : undefined
  const g = e.group ? relationGroup(e.group) : undefined
  const NodeLink = ({ n }: { n: GraphNode }) => (
    <button type="button" className="link font-bold" onClick={() => onSelect(n.id)}>{n.title}</button>
  )
  return (
    <section className="panel overflow-hidden" aria-labelledby="edge-h">
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 p-4 dark:border-white/5">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {e.kind === 'wikidata'
              ? <><LineSample kind="solid" color={g?.color} arrow /> ウィキデータの関係{g && `（${g.label}）`}</>
              : <><LineSample kind="dashed" /> ウィキペディアの記事リンク</>}
          </p>
          <h2 id="edge-h" className="text-lg font-bold leading-snug">{e.label}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="関係線の選択を解除" className="rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
      </div>
      <div className="space-y-3 p-4 text-sm">
        {r && prop ? (
          <>
            <p className="leading-relaxed">
              <NodeLink n={a} /> の{prop.label}は <NodeLink n={b} />
              <RelationPeriod v={{ relation: r }} />
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              逆向きに見ると：<NodeLink n={b} /> の{prop.inverse}が <NodeLink n={a} />
            </p>
            <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
              <dt className="text-slate-500">プロパティ</dt><dd>{r.pid}</dd>
              <dt className="text-slate-500">ランク</dt><dd>{r.rank === 'preferred' ? '推奨' : '通常'}</dd>
              <dt className="text-slate-500">出典</dt><dd>{r.referenceCount}件</dd>
            </dl>
            <SourceList v={{ relation: r }} />
          </>
        ) : (
          <>
            <p className="leading-relaxed"><NodeLink n={a} /> と <NodeLink n={b} /></p>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {e.relation ? RELATION_LABELS[e.relation].description : ''}。記事どうしのリンク・類似を表すもので、
              親子・取引・提携などの確定した関係を意味しません。
            </p>
          </>
        )}
      </div>
    </section>
  )
}

function NodePanel({ node: n, edges, nodes, expanding, expandCount, onExpand, onHide, onRecenter, onSelect }: {
  node: GraphNode
  edges: GraphEdge[]
  nodes: Record<string, GraphNode>
  expanding: boolean
  expandCount: number
  onExpand: () => void
  onHide: () => void
  onRecenter: () => void
  onSelect: (id: string) => void
}) {
  const atMaxDepth = n.depth >= GRAPH_CONFIG.maxDepth
  return (
    <section className="panel overflow-hidden" aria-labelledby="node-h">
      <div className="flex gap-3 border-b border-slate-100 p-4 dark:border-white/5">
        <Thumb image={n.image} category={n.category ?? 'other'} alt={n.title} size={84} rounded="rounded-xl" />
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-1">
            {n.category ? <CategoryBadge id={n.category} /> : <span className="chip bg-slate-100 text-slate-500 dark:bg-white/5">未判定</span>}
            <span className="chip bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400">{n.isRoot ? '中心' : `${n.depth}階層目`}</span>
          </div>
          <h2 id="node-h" className="text-lg font-bold leading-snug">{n.title}</h2>
          {n.description && <p className="text-sm text-slate-500 dark:text-slate-400">{n.description}</p>}
        </div>
      </div>
      <div className="space-y-3 p-4">
        {n.extract && <p className="line-clamp-5 text-sm">{n.extract}</p>}
        {n.image && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            画像：{n.image.artist ?? '作者不明'} / {n.image.licenseName}（<a className="link" href={n.image.sourceUrl} target="_blank" rel="noopener noreferrer">ウィキメディア・コモンズ</a>）
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-primary col-span-2" onClick={onExpand} disabled={expanding || atMaxDepth}>
            {expanding ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" /> 取得中…</>
              : atMaxDepth ? `最大${GRAPH_CONFIG.maxDepth}階層に達しています`
              : <><Plus size={16} aria-hidden="true" /> 関連項目を展開（{expandCount}件）</>}
          </button>
          {n.noArticle ? (
            <a href={wikidataUrl(n.qid!)} target="_blank" rel="noopener noreferrer" className="btn-outline">ウィキデータ <ExternalLink size={14} aria-hidden="true" /></a>
          ) : (
            <Link to={entityPath(n.lang, n.title)} className="btn-outline">詳細を見る <ArrowRight size={15} aria-hidden="true" /></Link>
          )}
          {n.isRoot
            ? <span className="btn-outline pointer-events-none opacity-50">中心の記事</span>
            : n.noArticle
              ? <span className="btn-outline pointer-events-none text-xs opacity-50" title="記事がない項目は中心にできません">記事なし</span>
              : <button type="button" className="btn-outline" onClick={onRecenter}><Crosshair size={15} aria-hidden="true" /> 中心にする</button>}
          {!n.isRoot && (
            <button type="button" className="btn-ghost col-span-2 !min-h-9 text-xs" onClick={onHide}><EyeOff size={14} aria-hidden="true" /> このノードを非表示</button>
          )}
        </div>
        {edges.length > 0 && (
          <div>
            <h3 className="panel-title mb-1">つながり（{edges.length}）</h3>
            <ul className="max-h-48 space-y-0.5 overflow-y-auto text-sm">
              {edges.map((e) => {
                const other = nodes[e.source === n.id ? e.target : e.source]
                if (!other) return null
                return (
                  <li key={e.id}>
                    <button type="button" onClick={() => onSelect(other.id)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-brand-50 dark:hover:bg-brand-600/15">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: categoryHex(other.category) }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{other.title}</span>
                      <span className={`shrink-0 text-xs ${e.kind === 'wikidata' ? 'font-bold' : 'text-slate-500 dark:text-slate-400'}`}
                        style={e.kind === 'wikidata' && e.group ? { color: relationGroup(e.group).color } : undefined}>
                        {edgeLabelFrom(e, n.id)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

/** 相関図の内容を一覧でも確認できるようにする（要件 16.4） */
function NodeList({ nodes, selectedId, onSelect }: { nodes: GraphNode[]; selectedId?: string; onSelect: (id: string) => void }) {
  const sorted = [...nodes].sort((a, b) => a.depth - b.depth)
  return (
    <section className="panel p-3">
      <details open>
        <summary className="panel-title cursor-pointer px-1"><ListTree size={15} aria-hidden="true" /> ノード一覧（{nodes.length}）</summary>
        <ul className="mt-2 max-h-[40vh] space-y-0.5 overflow-y-auto">
          {sorted.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => onSelect(n.id)} aria-pressed={n.id === selectedId}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm ${n.id === selectedId ? 'bg-brand-600 font-bold text-white' : 'hover:bg-brand-50 dark:hover:bg-brand-600/15'}`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/60" style={{ background: categoryHex(n.category) }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{n.title}</span>
                <span className={`text-[11px] ${n.id === selectedId ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>{n.isRoot ? '中心' : `${n.depth}`}</span>
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

/** 相関図に表示中の画像のクレジット一覧（要件 7.5） */
function Credits({ nodes }: { nodes: GraphNode[] }) {
  const withImg = nodes.filter((n) => n.image)
  if (!withImg.length) return null
  return (
    <section className="panel p-3">
      <details>
        <summary className="panel-title cursor-pointer px-1">画像クレジット（{withImg.length}）</summary>
        <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto px-1 text-[12px] leading-snug text-slate-600 dark:text-slate-300">
          {withImg.map((n) => (
            <li key={n.id}>
              <span className="font-bold">{n.title}</span>：{n.image!.artist ?? '作者不明'}／
              {n.image!.licenseUrl ? <a className="link" href={n.image!.licenseUrl} target="_blank" rel="noopener noreferrer">{n.image!.licenseName}</a> : n.image!.licenseName}／
              <a className="link" href={n.image!.sourceUrl} target="_blank" rel="noopener noreferrer">出典</a>
            </li>
          ))}
        </ul>
        <p className="mt-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">画像はウィキメディア・コモンズより。縮小表示のみで改変していません。</p>
      </details>
    </section>
  )
}
