import { ArrowLeft, Check, Download, ExternalLink, ImageDown, Link2, Loader2, Minus, Plus, Printer, Scan, SquareDashed, StickyNote, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { entityPath, knowledgeMapsPath } from '../app/paths'
import { EmptyState } from '../components/ui/States'
import { KnowledgeMapCanvas, type KmCanvasHandle, type KmSelection } from '../features/knowledge-map/KnowledgeMapCanvas'
import {
  addEntityNode, addGroupNode, addMemoNode, addUserEdge, exportMapFile, KM_COLORS, KM_LIMITS, KmLimitError, kmColor, moveNodes,
  removeEdge, removeNode, renameMap, updateEdge, updateNode, type KmEdge, type KmNode, type KnowledgeMap,
} from '../features/knowledge-map/model'
import { EntityInput } from '../features/query/EntityInput'
import { useApplyTheme, useDocumentTitle } from '../hooks/useUi'
import { fetchItems, wikidataUrl } from '../services/wikidata/wikidata'
import { getMap, saveMap } from '../storage/mapStore'
import { settingsStore, useStore } from '../storage/localStore'
import { formatFetchedAt } from '../utils/date'
import { dateStamp, downloadJson, safeFileName } from '../utils/download'

// 知識マップの編集（S07）。変更は少し待ってから自動でブラウザ内（IndexedDB）に保存する。

type SaveState = { status: 'saved' | 'saving' | 'dirty'; at?: string } | { status: 'error'; message: string }

const SAVE_DELAY_MS = 600

export default function KnowledgeMapEditorPage() {
  const { id = '' } = useParams()
  const [map, setMap] = useState<KnowledgeMap | null | undefined>(undefined)
  const [loadError, setLoadError] = useState<string>()
  useEffect(() => {
    setMap(undefined)
    getMap(id).then((m) => setMap(m ?? null), (e: Error) => setLoadError(e.message))
  }, [id])
  useDocumentTitle(map ? `${map.title}（知識マップ）` : '知識マップ')

  if (loadError) return <Centered><EmptyState title="マップを読み込めませんでした">{loadError}</EmptyState></Centered>
  if (map === undefined) return <Centered><p className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" aria-hidden="true" /> 読み込み中…</p></Centered>
  if (map === null) {
    return <Centered><EmptyState title="マップが見つかりません">削除されたか、別のブラウザで作成したマップです。<Link className="link" to={knowledgeMapsPath()}>一覧に戻る</Link></EmptyState></Centered>
  }
  return <Editor key={map.id} initial={map} />
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-3xl px-3 py-8"><div className="panel">{children}</div></div>
}

function Editor({ initial }: { initial: KnowledgeMap }) {
  const theme = useApplyTheme()
  const settings = useStore(settingsStore)
  const [map, setMapState] = useState(initial)
  const [selection, setSelection] = useState<KmSelection>()
  const [connectFrom, setConnectFrom] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [save, setSave] = useState<SaveState>({ status: 'saved', at: initial.updatedAt })
  const [adding, setAdding] = useState(false)
  const canvas = useRef<KmCanvasHandle>(null)
  const latest = useRef(map)
  const dirty = useRef(false)

  // 変更は最新のマップ（latest）に同期的に適用する。追加した項目の ID などをすぐ使えるようにするため
  const run = useCallback(<T extends { map: KnowledgeMap }>(f: (m: KnowledgeMap) => T): T | undefined => {
    try {
      const r = f(latest.current)
      if (r.map !== latest.current) { dirty.current = true; latest.current = r.map; setMapState(r.map) }
      return r
    } catch (e) {
      if (e instanceof KmLimitError) { setNotice(e.message); return undefined }
      throw e
    }
  }, [])
  const apply = useCallback((f: (m: KnowledgeMap) => KnowledgeMap) => { run((m) => ({ map: f(m) })) }, [run])

  // 自動保存（変更が止まってから保存する。画面を離れるときは待たずに保存する）
  useEffect(() => {
    if (!dirty.current) return
    setSave({ status: 'dirty' })
    const t = setTimeout(() => {
      dirty.current = false
      setSave({ status: 'saving' })
      saveMap(latest.current).then(() => setSave({ status: 'saved', at: new Date().toISOString() }), (e: Error) => { dirty.current = true; setSave({ status: 'error', message: e.message }) })
    }, SAVE_DELAY_MS)
    return () => clearTimeout(t)
  }, [map])
  useEffect(() => () => { if (dirty.current) void saveMap(latest.current).catch(() => {}) }, [])
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => { if (dirty.current) { void saveMap(latest.current).catch(() => {}); e.preventDefault() } }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])

  const selectedNode = selection?.type === 'node' ? map.nodes.find((n) => n.id === selection.id) : undefined
  const selectedEdge = selection?.type === 'edge' ? map.edges.find((e) => e.id === selection.id) : undefined

  const onSelect = (s: KmSelection) => {
    // 関係線の追加中：2つ目の項目を選んだらつなぐ
    if (connectFrom && s?.type === 'node') {
      if (s.id === connectFrom) { setConnectFrom(undefined); return }
      const r = run((m) => addUserEdge(m, connectFrom, s.id))
      if (r?.reason) setNotice(r.reason)
      setConnectFrom(undefined)
      // 作った関係線を選び、名前をすぐ編集できるようにする
      if (r?.id) setSelection({ type: 'edge', id: r.id })
      return
    }
    setConnectFrom(undefined)
    setSelection(s)
  }

  const addEntity = async (v: { qid: string; label: string } | undefined) => {
    if (!v) return
    setAdding(true)
    const item = await fetchItems([v.qid], settings.searchLang).then((m) => m.get(v.qid), () => undefined)
    const r = run((m) => addEntityNode(m, { qid: v.qid, label: item?.label ?? v.label, description: item?.description, title: item?.title, lang: settings.searchLang }, canvas.current?.center() ?? { x: 0, y: 0 }))
    setAdding(false)
    if (!r) return
    if (r.existed) setNotice(`「${v.label}」は既にマップにあります`)
    setSelection({ type: 'node', id: r.id })
    // キャンバスへの反映（描画）を待ってから中央に寄せる
    setTimeout(() => canvas.current?.focus(r.id), 50)
  }

  const addLocal = (kind: 'memo' | 'group') => {
    const pos = canvas.current?.center() ?? { x: 0, y: 0 }
    const r = run((m) => (kind === 'memo' ? addMemoNode(m, pos) : addGroupNode(m, pos)))
    if (r) setSelection({ type: 'node', id: r.id })
  }

  const deleteSelected = () => {
    if (selectedNode) { apply((m) => removeNode(m, selectedNode.id)); setSelection(undefined) }
    else if (selectedEdge) { apply((m) => removeEdge(m, selectedEdge.id)); setSelection(undefined) }
  }

  // Delete キーで削除（入力欄にいるときは除く）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'Delete' || e.key === 'Backspace') { if (selection) { e.preventDefault(); deleteSelected() } }
      if (e.key === 'Escape') { setConnectFrom(undefined); setSelection(undefined) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const exportJson = () => downloadJson(`${safeFileName(map.title, 'knowledge-map')}_${dateStamp()}.json`, exportMapFile(latest.current))
  const groups = map.nodes.filter((n) => n.kind === 'group')
  const exportPng = async () => {
    const cy = canvas.current?.core()
    if (!cy || !cy.nodes().length) { setNotice('項目を追加してから保存してください'); return }
    try {
      const [{ downloadCytoscapePng }, { KM_ATTRIBUTION }] = await Promise.all([import('../features/export/png'), import('../features/knowledge-map/model')])
      const m = latest.current
      await downloadCytoscapePng(cy, `${safeFileName(m.title, 'knowledge-map')}_${dateStamp()}.png`, {
        title: `知識マップ：${m.title}（項目 ${m.nodes.filter((n) => n.kind !== 'group').length} 件・関係線 ${m.edges.length} 本）`,
        lines: [
          '実線＝ウィキデータの関係、破線＝ウィキペディアのリンク（確定した関係ではありません）、紫の点線＝利用者が追加した関係。',
          KM_ATTRIBUTION,
          `書き出し日時：${formatFetchedAt(new Date().toISOString())}`,
        ],
      }, theme, { clearClasses: 'sel connect-from' })
    } catch (e) { setNotice(`画像を作れませんでした：${(e as Error).message}`) }
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-3 px-3 py-4 sm:px-5">
      {/* 上部：タイトル・保存状態・書き出し */}
      <div className="flex flex-wrap items-center gap-2">
        <Link to={knowledgeMapsPath()} className="btn-ghost !min-h-9 !px-2 text-sm"><ArrowLeft size={16} aria-hidden="true" /> 一覧</Link>
        <input value={map.title} onChange={(e) => apply((m) => renameMap(m, e.target.value))} maxLength={KM_LIMITS.title} aria-label="マップのタイトル"
          className="order-first min-h-10 min-w-0 flex-1 basis-full rounded-lg sm:order-none sm:basis-0 border border-transparent bg-transparent px-2 text-xl font-bold hover:border-slate-300 focus:border-brand-600 dark:hover:border-white/15" />
        <SaveStatus state={save} />
        <button type="button" className="btn-outline !min-h-9 text-sm" onClick={exportJson}><Download size={15} aria-hidden="true" /> JSON</button>
        <button type="button" className="btn-outline !min-h-9 text-sm" onClick={exportPng} title="出典付きの PNG 画像で保存"><ImageDown size={15} aria-hidden="true" /> PNG</button>
        <button type="button" className="btn-outline !min-h-9 text-sm" onClick={() => window.print()} title="ブラウザの印刷機能で印刷・PDF に保存"><Printer size={15} aria-hidden="true" /> 印刷・PDF</button>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          {/* 道具 */}
          <div className="panel flex flex-wrap items-end gap-2 p-2">
            <div className="min-w-[240px] flex-1">
              <EntityInput label="項目を追加（ウィキデータから検索）" lang={settings.searchLang} value={undefined} onChange={addEntity} placeholder="人物・場所・作品などの名前" />
            </div>
            {adding && <Loader2 size={16} className="mb-3 animate-spin text-slate-500 dark:text-slate-400" aria-label="追加中" />}
            <ToolButton onClick={() => addLocal('memo')} icon={<StickyNote size={16} />}>メモ</ToolButton>
            <ToolButton onClick={() => addLocal('group')} icon={<SquareDashed size={16} />}>グループ</ToolButton>
            <ToolButton onClick={() => { if (selectedNode && selectedNode.kind !== 'group') setConnectFrom(connectFrom ? undefined : selectedNode.id); else setNotice('つなぐ元の項目を選んでから押してください') }}
              icon={<Link2 size={16} />} pressed={!!connectFrom}>つなぐ</ToolButton>
            <ToolButton onClick={deleteSelected} icon={<Trash2 size={16} />} disabled={!selection}>削除</ToolButton>
          </div>

          {(connectFrom || notice) && (
            <p role="status" className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${connectFrom ? 'bg-violet-50 text-violet-900 dark:bg-violet-500/15 dark:text-violet-100' : 'bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-100'}`}>
              <span className="flex-1">{connectFrom ? `「${map.nodes.find((n) => n.id === connectFrom)?.label}」からつなぐ相手の項目を選んでください（もう一度押す・Esc で取り消し）` : notice}</span>
              {!connectFrom && <button type="button" onClick={() => setNotice(undefined)} aria-label="閉じる" className="-my-1.5 flex h-8 w-8 items-center justify-center rounded hover:bg-white/50"><X size={14} /></button>}
            </p>
          )}

          {/* キャンバス */}
          <div className="panel relative h-[60vh] min-h-[360px] overflow-hidden">
            <KnowledgeMapCanvas ref={canvas} map={map} selection={selection} connectFrom={connectFrom} theme={theme}
              onSelect={onSelect} onMove={(moves) => apply((m) => moveNodes(m, moves))} />
            {map.nodes.length === 0 && (
              <p className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-500">
                上の欄から項目を検索して追加するか、「メモ」「グループ」で追加してください。<br />項目はドラッグで自由に動かせます。
              </p>
            )}
            <div className="absolute bottom-2 right-2 flex flex-col gap-1">
              <IconButton label="拡大" onClick={() => canvas.current?.zoomIn()}><Plus size={16} /></IconButton>
              <IconButton label="縮小" onClick={() => canvas.current?.zoomOut()}><Minus size={16} /></IconButton>
              <IconButton label="全体を表示" onClick={() => canvas.current?.fit()}><Scan size={16} /></IconButton>
            </div>
          </div>
          <Legend />
        </div>

        {/* 右：選択中の項目・関係線の編集 */}
        <aside className="space-y-3" aria-label="選択中の要素">
          {selectedNode && <NodeEditor node={selectedNode} groups={groups} onChange={(p) => apply((m) => updateNode(m, selectedNode.id, p))} onDelete={deleteSelected} onConnect={() => setConnectFrom(selectedNode.id)} />}
          {selectedEdge && <EdgeEditor edge={selectedEdge} map={map} onChange={(p) => apply((m) => updateEdge(m, selectedEdge.id, p))} onDelete={deleteSelected} />}
          {!selection && (
            <section className="panel p-4 text-sm">
              <h2 className="panel-title mb-2">使い方</h2>
              <ul className="list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
                <li>項目・メモ・グループを追加し、ドラッグで配置します。</li>
                <li>項目を選んで「つなぐ」を押し、相手を選ぶと関係線を引けます。</li>
                <li>選んだ項目・関係線は、右の欄で名前・メモ・色・グループを変えられます。</li>
                <li>変更は自動でこのブラウザに保存されます。</li>
              </ul>
            </section>
          )}
        </aside>
      </div>

      <ElementList map={map} selection={selection} onSelect={(s) => { onSelect(s); if (s) canvas.current?.focus(s.type === 'node' ? s.id : (map.edges.find((e) => e.id === s.id)?.source ?? '')) }} />
    </div>
  )
}

function SaveStatus({ state }: { state: SaveState }) {
  if (state.status === 'error') return <span role="alert" className="text-xs font-bold text-red-600">保存できませんでした：{state.message}</span>
  if (state.status === 'saving' || state.status === 'dirty') return <span className="flex items-center gap-1 text-xs text-slate-500"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> 保存中…</span>
  return <span className="flex items-center gap-1 text-xs text-slate-500" role="status"><Check size={12} aria-hidden="true" /> 保存済み{state.at && `（${formatFetchedAt(state.at)}）`}</span>
}

function ToolButton({ children, icon, onClick, pressed, disabled }: { children: ReactNode; icon: ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={pressed}
      className={`btn-outline !min-h-11 text-sm ${pressed ? '!border-violet-600 !bg-violet-600 !text-white' : ''} disabled:opacity-40`}>
      <span aria-hidden="true">{icon}</span> {children}
    </button>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 dark:border-white/10 dark:bg-[#111a30] dark:text-slate-200">
      {children}
    </button>
  )
}

function UserBadge() {
  return <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">自分で追加</span>
}

function PublicBadge({ origin }: { origin: 'wikidata' | 'wikipedia' | 'public' }) {
  const label = origin === 'wikipedia' ? 'ウィキペディア（確定した関係ではありません）' : 'ウィキデータ'
  return <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">{label}</span>
}

function NodeEditor({ node, groups, onChange, onDelete, onConnect }: {
  node: KmNode; groups: KmNode[]; onChange: (p: Partial<Pick<KmNode, 'label' | 'note' | 'color' | 'parent'>>) => void; onDelete: () => void; onConnect: () => void
}) {
  const kindLabel = node.kind === 'entity' ? '項目' : node.kind === 'memo' ? 'メモ' : 'グループ'
  return (
    <section className="panel space-y-3 p-4 text-sm" aria-label={`選択中の${kindLabel}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="panel-title">{kindLabel}</h2>
        {node.origin === 'user' ? <UserBadge /> : <PublicBadge origin="public" />}
      </div>
      {node.kind === 'entity' ? (
        <div>
          <p className="text-base font-bold">{node.label}</p>
          {node.description && <p className="text-xs text-slate-500 dark:text-slate-400">{node.description}</p>}
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
            {node.title && node.lang && <Link className="link" to={entityPath(node.lang, node.title)}>詳細を見る</Link>}
            {node.qid && <a className="link inline-flex items-center gap-0.5" href={wikidataUrl(node.qid)} target="_blank" rel="noopener noreferrer">ウィキデータ {node.qid} <ExternalLink size={11} aria-hidden="true" /></a>}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">公開データの項目の名前は変更できません（自分の情報はメモに書いてください）。</p>
        </div>
      ) : (
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-slate-500">名前</span>
          <input value={node.label} onChange={(e) => onChange({ label: e.target.value })} maxLength={KM_LIMITS.label}
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 dark:border-white/15 dark:bg-[#0f1830]" />
        </label>
      )}
      <label className="block">
        <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-500">メモ <UserBadge /></span>
        <textarea value={node.note ?? ''} onChange={(e) => onChange({ note: e.target.value })} maxLength={KM_LIMITS.note} rows={4}
          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#0f1830]" />
      </label>
      <fieldset>
        <legend className="mb-1 text-xs font-bold text-slate-500">色</legend>
        <div className="flex flex-wrap gap-1.5">
          {KM_COLORS.map((c) => (
            <button key={c.id} type="button" onClick={() => onChange({ color: c.id })} aria-pressed={node.color === c.id} aria-label={c.label} title={c.label}
              className={`h-8 w-8 rounded-full border-2 ${node.color === c.id ? 'ring-2 ring-brand-600 ring-offset-2 dark:ring-offset-[#111a30]' : ''}`}
              style={{ background: c.fill, borderColor: c.border }} />
          ))}
        </div>
      </fieldset>
      {node.kind !== 'group' && (
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-slate-500">グループ</span>
          <select value={node.parent ?? ''} onChange={(e) => onChange({ parent: e.target.value || undefined })}
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 dark:border-white/15 dark:bg-[#0f1830]">
            <option value="">なし</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.label || '（名前なし）'}</option>)}
          </select>
          {groups.length === 0 && <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">「グループ」でグループを作ると選べます。</span>}
        </label>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {node.kind !== 'group' && <button type="button" className="btn-outline !min-h-9 text-sm" onClick={onConnect}><Link2 size={15} aria-hidden="true" /> ここからつなぐ</button>}
        <button type="button" className="btn-outline !min-h-9 text-sm text-red-600" onClick={onDelete}><Trash2 size={15} aria-hidden="true" /> 削除</button>
      </div>
    </section>
  )
}

function EdgeEditor({ edge, map, onChange, onDelete }: { edge: KmEdge; map: KnowledgeMap; onChange: (p: Partial<Pick<KmEdge, 'label' | 'note'>>) => void; onDelete: () => void }) {
  const name = (id: string) => map.nodes.find((n) => n.id === id)?.label ?? '?'
  return (
    <section className="panel space-y-3 p-4 text-sm" aria-label="選択中の関係線">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="panel-title">関係線</h2>
        {edge.origin === 'user' ? <UserBadge /> : <PublicBadge origin={edge.origin} />}
      </div>
      <p className="font-bold">{name(edge.source)} → {name(edge.target)}</p>
      {edge.origin === 'user' ? (
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-slate-500">関係の名前</span>
          <input value={edge.label} onChange={(e) => onChange({ label: e.target.value })} maxLength={KM_LIMITS.edgeLabel} autoFocus
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 dark:border-white/15 dark:bg-[#0f1830]" />
        </label>
      ) : (
        <p>関係：{edge.label}{edge.pid && <span className="ml-1 text-xs text-slate-500">（{edge.pid}）</span>}<span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">公開データの関係の名前は変更できません。</span></p>
      )}
      <label className="block">
        <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-500">メモ <UserBadge /></span>
        <textarea value={edge.note ?? ''} onChange={(e) => onChange({ note: e.target.value })} maxLength={KM_LIMITS.note} rows={3}
          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#0f1830]" />
      </label>
      <button type="button" className="btn-outline !min-h-9 text-sm text-red-600" onClick={onDelete}><Trash2 size={15} aria-hidden="true" /> 削除</button>
    </section>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-slate-600 dark:text-slate-300" aria-label="凡例">
      <span className="flex items-center gap-1.5"><svg width="28" height="6" aria-hidden="true"><line x1="0" y1="3" x2="28" y2="3" stroke="#64748b" strokeWidth="2" /></svg> ウィキデータの関係</span>
      <span className="flex items-center gap-1.5"><svg width="28" height="6" aria-hidden="true"><line x1="0" y1="3" x2="28" y2="3" stroke="#64748b" strokeWidth="2" strokeDasharray="6 4" /></svg> ウィキペディアのリンク・類似（確定した関係ではない）</span>
      <span className="flex items-center gap-1.5"><svg width="28" height="6" aria-hidden="true"><line x1="0" y1="3" x2="28" y2="3" stroke="#7c3aed" strokeWidth="2.5" strokeDasharray="2 3" /></svg> 自分で追加した関係</span>
      <span className="flex items-center gap-1.5"><span className="inline-block h-3.5 w-5 rounded border-2 border-dashed" style={{ borderColor: kmColor('yellow').border, background: kmColor('yellow').fill }} aria-hidden="true" /> メモ（自分で追加）</span>
    </div>
  )
}

/** 一覧（キャンバスを使わずに確認・選択できるように） */
function ElementList({ map, selection, onSelect }: { map: KnowledgeMap; selection: KmSelection; onSelect: (s: KmSelection) => void }) {
  const name = (id: string) => map.nodes.find((n) => n.id === id)?.label ?? '?'
  const kind = (n: KmNode) => (n.kind === 'entity' ? '項目' : n.kind === 'memo' ? 'メモ' : 'グループ')
  return (
    <details className="panel p-3 text-sm" open={map.nodes.length > 0 && map.nodes.length <= 30}>
      <summary className="cursor-pointer font-bold">一覧（項目 {map.nodes.length} 件・関係線 {map.edges.length} 本）</summary>
      <div className="mt-2 grid gap-4 md:grid-cols-2">
        <ul className="space-y-0.5" aria-label="項目の一覧">
          {map.nodes.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => onSelect({ type: 'node', id: n.id })} aria-current={selection?.type === 'node' && selection.id === n.id}
                className="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-slate-50 aria-[current=true]:bg-brand-50 dark:hover:bg-white/5 dark:aria-[current=true]:bg-brand-600/20">
                <span className="h-3 w-3 shrink-0 rounded-sm border-2" style={{ background: kmColor(n.color).fill, borderColor: kmColor(n.color).border }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{n.label || '（名前なし）'}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{kind(n)}{n.parent && `・${name(n.parent)}`}</span>
              </button>
            </li>
          ))}
        </ul>
        <ul className="space-y-0.5" aria-label="関係線の一覧">
          {map.edges.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => onSelect({ type: 'edge', id: e.id })} aria-current={selection?.type === 'edge' && selection.id === e.id}
                className="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-slate-50 aria-[current=true]:bg-brand-50 dark:hover:bg-white/5 dark:aria-[current=true]:bg-brand-600/20">
                <span className="min-w-0 flex-1 truncate">{name(e.source)} → {name(e.target)}：{e.label}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{e.origin === 'user' ? '自分で追加' : e.origin === 'wikidata' ? 'ウィキデータ' : 'ウィキペディア'}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  )
}
