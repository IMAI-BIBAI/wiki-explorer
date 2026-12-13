import cytoscape, { type Core, type ElementDefinition, type NodeSingular, type StylesheetJson } from 'cytoscape'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { kmColor, type KnowledgeMap } from './model'

// 知識マップの編集用キャンバス（Cytoscape.js）。自由配置（ドラッグ）・選択・関係線の追加に使う。
// 線種：ウィキデータ＝実線、ウィキペディア＝破線（確定した関係ではない）、利用者が追加＝点線（紫）。

export interface KmCanvasHandle {
  fit: () => void
  zoomIn: () => void
  zoomOut: () => void
  /** 画面の中央（モデル座標）。新しい項目の置き場所に使う */
  center: () => { x: number; y: number }
  focus: (id: string) => void
  /** 現在の描画（PNG 出力用。第7段階の出力で使う） */
  core: () => Core | null
}

export type KmSelection = { type: 'node' | 'edge'; id: string } | undefined

interface Props {
  map: KnowledgeMap
  selection: KmSelection
  /** 関係線の追加中：始点の項目 */
  connectFrom?: string
  theme: 'light' | 'dark'
  onSelect: (s: KmSelection) => void
  onMove: (moves: Array<{ id: string; x: number; y: number }>) => void
  ref?: Ref<KmCanvasHandle>
}

const FONT = 'Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif'

function buildStyle(theme: 'light' | 'dark'): StylesheetJson {
  const dark = theme === 'dark'
  const edgeText = dark ? '#cbd5e1' : '#334155'
  const textBg = dark ? '#0f172a' : '#ffffff'
  return [
    {
      selector: 'node',
      style: {
        shape: 'round-rectangle', width: 'data(w)', height: 'data(h)', padding: '0px',
        'background-color': 'data(fill)', 'border-color': 'data(border)', 'border-width': 2,
        label: 'data(label)', 'font-family': FONT, 'font-size': 13, color: '#1e293b',
        'text-valign': 'center', 'text-halign': 'center', 'text-wrap': 'wrap', 'text-max-width': '170px',
        'min-zoomed-font-size': 6,
      },
    },
    // メモ（利用者が作成）：破線の枠
    { selector: 'node.memo', style: { 'border-style': 'dashed', 'border-width': 2.5 } },
    // グループ：中の項目を囲む枠
    {
      selector: 'node.group',
      style: {
        'background-opacity': 0.35, 'border-style': 'dashed', 'border-width': 2,
        'text-valign': 'top', 'text-halign': 'center', 'text-margin-y': -4, 'font-weight': 'bold',
        color: dark ? '#e2e8f0' : '#1e293b', padding: '24px',
        'text-background-color': textBg, 'text-background-opacity': 0.85, 'text-background-padding': '2px',
      },
    },
    { selector: 'node.group:childless', style: { width: 160, height: 90 } },
    {
      selector: 'edge',
      style: {
        width: 2, 'curve-style': 'bezier', 'line-color': dark ? '#94a3b8' : '#64748b',
        'target-arrow-shape': 'triangle', 'target-arrow-color': dark ? '#94a3b8' : '#64748b', 'arrow-scale': 0.9,
        label: 'data(label)', 'font-family': FONT, 'font-size': 10, color: edgeText,
        'text-rotation': 'autorotate', 'text-background-color': textBg, 'text-background-opacity': 0.9, 'text-background-padding': '2px',
        'min-zoomed-font-size': 7,
      },
    },
    { selector: 'edge.wikipedia', style: { 'line-style': 'dashed', 'line-dash-pattern': [7, 4], 'target-arrow-shape': 'none' } },
    { selector: 'edge.user', style: { 'line-style': 'dotted', 'line-color': '#7c3aed', 'target-arrow-color': '#7c3aed', width: 2.6, color: dark ? '#ddd6fe' : '#5b21b6' } },
    { selector: 'node.sel', style: { 'overlay-color': '#2563eb', 'overlay-opacity': 0.18, 'overlay-padding': 6, 'border-width': 4, 'border-color': '#2563eb' } },
    { selector: 'edge.sel', style: { width: 4.5, 'overlay-color': '#2563eb', 'overlay-opacity': 0.18, 'overlay-padding': 5 } },
    { selector: 'node.connect-from', style: { 'border-width': 5, 'border-color': '#7c3aed', 'border-style': 'solid' } },
  ]
}

// 項目の大きさを名前の長さから決める（Cytoscape の width: 'label' は非推奨で、描画されないことがあるため自前で測る）
const MAX_TEXT_W = 170
const LINE_H = 17
const PAD = 20
let measureCtx: CanvasRenderingContext2D | null | undefined
function textWidth(s: string): number {
  if (measureCtx === undefined) {
    try { measureCtx = document.createElement('canvas').getContext('2d') } catch { measureCtx = null }
    if (measureCtx) measureCtx.font = `13px ${FONT}`
  }
  return measureCtx ? measureCtx.measureText(s).width : s.length * 13
}
export function labelBox(label: string): { w: number; h: number } {
  const lines = label.split('\n').map((l) => Math.max(1, Math.ceil(textWidth(l) / MAX_TEXT_W)))
  const widest = Math.max(...label.split('\n').map((l) => Math.min(MAX_TEXT_W, textWidth(l))))
  return { w: Math.ceil(widest) + PAD, h: lines.reduce((a, b) => a + b, 0) * LINE_H + PAD }
}

function nodeElement(n: KnowledgeMap['nodes'][number], selected: boolean, connectFrom: boolean): ElementDefinition {
  const c = kmColor(n.color)
  const label = n.label || '（名前なし）'
  const box = labelBox(label)
  return {
    group: 'nodes',
    data: { id: n.id, label, w: box.w, h: box.h, fill: c.fill, border: c.border, ...(n.parent ? { parent: n.parent } : {}) },
    classes: [n.kind, n.origin, selected ? 'sel' : '', connectFrom ? 'connect-from' : ''].filter(Boolean).join(' '),
    position: { x: n.x, y: n.y },
  }
}

export function KnowledgeMapCanvas({ map, selection, connectFrom, theme, onSelect, onMove, ref }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const handlers = useRef({ onSelect, onMove })
  handlers.current = { onSelect, onMove }
  const fitted = useRef(false)

  useEffect(() => {
    const cy = cytoscape({ container: containerRef.current, style: buildStyle(theme), minZoom: 0.15, maxZoom: 3, boxSelectionEnabled: false, autounselectify: true })
    cy.on('tap', 'node', (e) => handlers.current.onSelect({ type: 'node', id: e.target.id() }))
    cy.on('tap', 'edge', (e) => handlers.current.onSelect({ type: 'edge', id: e.target.id() }))
    cy.on('tap', (e) => { if (e.target === cy) handlers.current.onSelect(undefined) })
    // ドラッグを終えたら、動かした項目（グループなら中の項目も）の位置を保存する
    cy.on('dragfree', 'node', (e) => {
      const n = e.target as NodeSingular
      const moved = [n, ...n.descendants().toArray()].filter((x) => x.isNode() && !(x as NodeSingular).isParent()) as NodeSingular[]
      handlers.current.onMove(moved.map((x) => ({ id: x.id(), x: Math.round(x.position('x')), y: Math.round(x.position('y')) })))
    })
    cyRef.current = cy
    fitted.current = false
    if (import.meta.env.DEV) (window as unknown as { __kmCy?: Core }).__kmCy = cy
    return () => { cy.destroy(); cyRef.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { cyRef.current?.style(buildStyle(theme)) }, [theme])

  // マップの内容を描画に反映する（差分だけ）
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const nodeIds = new Set(map.nodes.map((n) => n.id))
    const edgeIds = new Set(map.edges.map((e) => e.id))
    cy.batch(() => {
      cy.elements().forEach((el) => { const id = el.id(); if (el.isNode() ? !nodeIds.has(id) : !edgeIds.has(id)) el.remove() })
      // グループを先に追加する（中の項目の parent に必要）
      const ordered = [...map.nodes].sort((a, b) => Number(b.kind === 'group') - Number(a.kind === 'group'))
      for (const n of ordered) {
        const def = nodeElement(n, selection?.type === 'node' && selection.id === n.id, connectFrom === n.id)
        const el = cy.getElementById(n.id)
        if (el.empty()) { cy.add(def); continue }
        el.data(def.data)
        el.classes(def.classes as string)
        const parents = (el as NodeSingular).parent().toArray()
        const parentId = parents.length ? parents[0].id() : undefined
        if (parentId !== n.parent) (el as NodeSingular).move({ parent: n.parent ?? null })
        // 位置は、読み込み直したときなど描画とずれている場合だけ合わせる（グループの位置は中の項目で決まる）
        if (n.kind !== 'group') {
          const p = (el as NodeSingular).position()
          if (Math.abs(p.x - n.x) > 1 || Math.abs(p.y - n.y) > 1) (el as NodeSingular).position({ x: n.x, y: n.y })
        }
      }
      for (const e of map.edges) {
        const data = { id: e.id, source: e.source, target: e.target, label: e.label }
        const classes = [e.origin, selection?.type === 'edge' && selection.id === e.id ? 'sel' : ''].filter(Boolean).join(' ')
        const el = cy.getElementById(e.id)
        if (el.empty()) cy.add({ group: 'edges', data, classes })
        else { el.data({ label: e.label }); el.classes(classes) }
      }
    })
    if (!fitted.current && map.nodes.length) {
      fitted.current = true
      cy.fit(undefined, 40)
      if (cy.zoom() > 1.4) cy.zoom({ level: 1.4, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } })
    }
  }, [map, selection, connectFrom])

  useImperativeHandle(ref, () => ({
    fit: () => { const cy = cyRef.current; if (cy?.elements().length) cy.animate({ fit: { eles: cy.elements(), padding: 40 }, duration: 250 }) },
    zoomIn: () => { const cy = cyRef.current; cy?.zoom({ level: cy.zoom() * 1.25, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }) },
    zoomOut: () => { const cy = cyRef.current; cy?.zoom({ level: cy.zoom() / 1.25, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }) },
    center: () => {
      const cy = cyRef.current
      if (!cy) return { x: 0, y: 0 }
      const pan = cy.pan()
      const z = cy.zoom()
      const cx = Math.round((cy.width() / 2 - pan.x) / z)
      const cyy = Math.round((cy.height() / 2 - pan.y) / z)
      // 既存の項目と重ならない場所を、中央から外側へ順に探す
      const boxes = cy.nodes().filter((n) => !n.isParent()).map((n) => n.boundingBox())
      const free = (x: number, y: number) => boxes.every((b) => x + 70 < b.x1 || x - 70 > b.x2 || y + 30 < b.y1 || y - 30 > b.y2)
      for (let r = 0; r <= 8; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dy = -r; dy <= r; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
            const x = cx + dx * 160
            const y = cyy + dy * 70
            if (free(x, y)) return { x, y }
          }
        }
      }
      return { x: cx, y: cyy }
    },
    focus: (id: string) => { const el = cyRef.current?.getElementById(id); if (el?.nonempty()) cyRef.current?.animate({ center: { eles: el }, duration: 250 }) },
    core: () => cyRef.current,
  }), [])

  return <div ref={containerRef} className="h-full w-full touch-none" role="img" aria-label={`知識マップ「${map.title}」。項目と関係線の一覧は下の「一覧」で確認・編集できます。`} />
}
