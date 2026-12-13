import cytoscape, { type Core, type ElementDefinition, type StylesheetJson } from 'cytoscape'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { categoryHex } from '../../config/categories'
import { relationGroup } from '../../config/relations'
import type { GraphEdge, GraphNode } from '../../types/models'
import { categoryIconDataUri } from './nodeIcons'

export interface GraphCanvasHandle {
  zoomIn: () => void
  zoomOut: () => void
  fit: () => void
  relayout: () => void
  resize: () => void
  focus: (id: string) => void
  /** 表示中のノードの位置（知識マップへ写すため） */
  positions: () => Record<string, { x: number; y: number }>
  /** Cytoscape 本体（PNG の書き出し用） */
  core: () => Core | null
}

interface Props {
  nodes: GraphNode[]
  edges: GraphEdge[]
  selectedId?: string
  /** 選択中の関係線 */
  selectedEdgeId?: string
  expandingIds: string[]
  layoutVersion: number
  theme: 'light' | 'dark'
  onSelect: (id: string | undefined) => void
  onSelectEdge: (id: string) => void
  onExpand: (id: string) => void
  ref?: Ref<GraphCanvasHandle>
}

// Cytoscape は引用符付きのフォント名を受け付けないため、引用符なしで指定する
const FONT = 'Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif'

function buildStyle(theme: 'light' | 'dark'): StylesheetJson {
  const dark = theme === 'dark'
  const text = dark ? '#e2e8f0' : '#1e293b'
  const textBg = dark ? '#0f172a' : '#ffffff'
  const edge = dark ? '#64748b' : '#94a3b8'
  return [
    {
      selector: 'node',
      style: {
        width: 56, height: 56,
        'background-color': 'data(color)',
        'border-width': 3, 'border-color': 'data(color)',
        label: 'data(label)',
        'font-family': FONT, 'font-size': 12, color: text,
        'text-valign': 'bottom', 'text-halign': 'center', 'text-margin-y': 6,
        'text-wrap': 'ellipsis', 'text-max-width': '120px',
        'text-background-color': textBg, 'text-background-opacity': 0.85,
        'text-background-padding': '2px', 'text-background-shape': 'roundrectangle',
        'min-zoomed-font-size': 7,
        'transition-property': 'opacity, border-width, border-color',
        'transition-duration': 150,
        'overlay-shape': 'ellipse',
      },
    },
    { selector: 'node.has-image', style: { 'background-image': 'data(img)', 'background-fit': 'cover', 'background-image-crossorigin': 'anonymous' } },
    { selector: 'node.no-image', style: { 'background-image': 'data(img)', 'background-width': '55%', 'background-height': '55%' } },
    { selector: 'node.root', style: { width: 88, height: 88, 'border-width': 5, 'border-color': '#f59e0b', 'font-size': 15, 'font-weight': 'bold', 'z-index': 5 } },
    { selector: 'node.expanding', style: { 'border-style': 'dashed', 'border-color': '#2563eb', 'border-width': 5 } },
    {
      selector: 'edge',
      style: {
        width: 1.6, 'line-color': edge, 'curve-style': 'bezier',
        'line-style': 'dashed', 'line-dash-pattern': [7, 4],
        label: 'data(label)', 'font-family': FONT, 'font-size': 9, color: dark ? '#94a3b8' : '#64748b',
        'text-rotation': 'autorotate', 'text-background-color': textBg, 'text-background-opacity': 0.9,
        'text-background-padding': '1px', 'min-zoomed-font-size': 10,
        opacity: 0.9,
      },
    },
    { selector: 'edge[relation = "mutual-link"]', style: { width: 2.6, 'line-color': dark ? '#60a5fa' : '#3b82f6' } },
    { selector: 'edge[relation = "similar"]', style: { opacity: 0.55 } },
    // 情報源ごとの線種（要件 6.4）: ウィキデータ=実線（矢印は主語→目的語）、利用者作成=点線
    {
      selector: 'edge[kind = "wikidata"]',
      style: {
        'line-style': 'solid', width: 2.4, 'line-color': 'data(color)',
        'target-arrow-shape': 'triangle', 'target-arrow-color': 'data(color)', 'arrow-scale': 0.9,
        color: dark ? '#e2e8f0' : '#334155', 'font-size': 10, 'font-weight': 'bold', 'min-zoomed-font-size': 8, opacity: 0.95,
      },
    },
    { selector: 'edge[kind = "user"]', style: { 'line-style': 'dotted' } },
    { selector: 'node.no-article', style: { 'border-style': 'double', 'border-width': 5 } },
    // 選択時の強調: 選択ノードとつながる要素以外を薄くする
    { selector: '.faded', style: { opacity: 0.12 } },
    { selector: 'edge.highlighted', style: { width: 3.5, 'line-color': '#2563eb', opacity: 1, 'font-size': 11, color: dark ? '#bfdbfe' : '#1d4ed8', 'z-index': 10, 'min-zoomed-font-size': 6 } },
    // ウィキデータの線は強調時も関係の色を保つ（色で種類を見分けられるように）
    { selector: 'edge.highlighted[kind = "wikidata"]', style: { width: 3.8, 'line-color': 'data(color)', 'target-arrow-color': 'data(color)' } },
    { selector: 'edge.sel', style: { width: 5, 'overlay-color': '#2563eb', 'overlay-opacity': 0.18, 'overlay-padding': 6, 'z-index': 30 } },
    { selector: 'node.sel', style: { 'border-color': '#2563eb', 'border-width': 7, 'overlay-color': '#2563eb', 'overlay-opacity': 0.15, 'overlay-padding': 8, 'overlay-shape': 'ellipse', 'z-index': 20 } },
  ]
}

const LAYOUT = {
  name: 'cose',
  animate: true,
  animationDuration: 450,
  randomize: false,
  fit: true,
  padding: 40,
  nodeRepulsion: () => 14000,
  idealEdgeLength: () => 120,
  edgeElasticity: () => 80,
  gravity: 0.3,
  numIter: 1200,
  nodeOverlap: 24,
  componentSpacing: 80,
} as const

function nodeData(n: GraphNode) {
  return {
    id: n.id,
    label: n.title,
    color: categoryHex(n.category),
    img: n.image ? n.image.thumbUrl : categoryIconDataUri(n.category),
  }
}
// 選択状態は画面側（React）で管理し、クラス "sel" で表す（Cytoscape 自身の選択機能は使わない）
const nodeClasses = (n: GraphNode, expanding: boolean, selected: boolean) =>
  [n.image ? 'has-image' : 'no-image', n.isRoot ? 'root' : '', expanding ? 'expanding' : '', n.noArticle ? 'no-article' : '', selected ? 'sel' : ''].filter(Boolean).join(' ')

function edgeData(e: GraphEdge) {
  return {
    id: e.id, source: e.source, target: e.target, label: e.label, kind: e.kind,
    // Cytoscape の data に undefined を入れるとセレクターが不安定になるため空文字にする
    relation: e.relation ?? '',
    color: e.group ? relationGroup(e.group).color : '#94a3b8',
  }
}

/** Cytoscape.js による相関図。React の状態と描画中の要素の差分だけを反映する */
export function GraphCanvas({ nodes, edges, selectedId, selectedEdgeId, expandingIds, layoutVersion, theme, onSelect, onSelectEdge, onExpand, ref }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const handlers = useRef({ onSelect, onExpand, onSelectEdge })
  handlers.current = { onSelect, onExpand, onSelectEdge }
  const lastLayout = useRef(-1)

  // 生成と破棄
  useEffect(() => {
    const cy = cytoscape({
      container: containerRef.current,
      style: buildStyle(theme),
      minZoom: 0.15,
      maxZoom: 3,
      boxSelectionEnabled: false,
      autounselectify: true,
    })
    cy.on('tap', 'node', (e) => handlers.current.onSelect(e.target.id()))
    cy.on('tap', 'edge', (e) => handlers.current.onSelectEdge(e.target.id()))
    cy.on('tap', (e) => { if (e.target === cy) handlers.current.onSelect(undefined) })
    cy.on('dbltap', 'node', (e) => handlers.current.onExpand(e.target.id()))
    cyRef.current = cy
    return () => { cy.destroy(); cyRef.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { cyRef.current?.style(buildStyle(theme)) }, [theme])

  // 要素の同期
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const nodeIds = new Set(nodes.map((n) => n.id))
    const edgeIds = new Set(edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target)).map((e) => e.id))
    const expanding = new Set(expandingIds)
    const added: ElementDefinition[] = []

    cy.batch(() => {
      cy.elements().forEach((el) => {
        const id = el.id()
        if (el.isNode() ? !nodeIds.has(id) : !edgeIds.has(id)) el.remove()
      })
      for (const n of nodes) {
        const el = cy.getElementById(n.id)
        if (el.nonempty()) {
          el.data(nodeData(n))
          el.classes(nodeClasses(n, expanding.has(n.id), n.id === selectedId))
        } else {
          // 新しいノードは、つながっている既存ノードの周りに置いてからレイアウトする
          const link = edges.find((e) => (e.target === n.id && cy.getElementById(e.source).nonempty()) || (e.source === n.id && cy.getElementById(e.target).nonempty()))
          const anchor = link ? cy.getElementById(link.source === n.id ? link.target : link.source) : undefined
          const base = anchor?.nonempty() ? anchor.position() : { x: 0, y: 0 }
          const angle = Math.random() * Math.PI * 2
          added.push({
            group: 'nodes',
            data: nodeData(n),
            classes: nodeClasses(n, expanding.has(n.id), n.id === selectedId),
            position: n.isRoot ? { x: 0, y: 0 } : { x: base.x + Math.cos(angle) * 140, y: base.y + Math.sin(angle) * 140 },
          })
        }
      }
      if (added.length) cy.add(added)
      for (const e of edges) {
        if (!edgeIds.has(e.id)) continue
        const el = cy.getElementById(e.id)
        const data = edgeData(e)
        const classes = e.id === selectedEdgeId ? 'sel' : ''
        if (el.nonempty()) {
          el.data(data)
          el.classes(classes)
        } else cy.add({ group: 'edges', data, classes })
      }
    })

    if (layoutVersion !== lastLayout.current && cy.nodes().length > 0) {
      lastLayout.current = layoutVersion
      cy.layout(LAYOUT).run()
    }
  }, [nodes, edges, expandingIds, layoutVersion, selectedId, selectedEdgeId])

  // 選択時の強調（関係線を選んだときは、その線と両端のノードを強調する）
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.batch(() => {
      cy.elements().removeClass('faded highlighted')
      const edge = selectedEdgeId ? cy.getElementById(selectedEdgeId) : undefined
      if (edge?.nonempty()) {
        const keep = edge.union(edge.connectedNodes())
        cy.elements().not(keep).addClass('faded')
        edge.addClass('highlighted')
        return
      }
      if (!selectedId) return
      const sel = cy.getElementById(selectedId)
      if (sel.empty()) return
      const hood = sel.closedNeighborhood()
      cy.elements().not(hood).addClass('faded')
      hood.edges().addClass('highlighted')
    })
  }, [selectedId, selectedEdgeId, nodes, edges])

  useImperativeHandle(ref, () => ({
    zoomIn: () => { const cy = cyRef.current; cy?.zoom({ level: cy.zoom() * 1.25, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }) },
    zoomOut: () => { const cy = cyRef.current; cy?.zoom({ level: cy.zoom() / 1.25, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } }) },
    fit: () => { cyRef.current?.animate({ fit: { eles: cyRef.current.elements(), padding: 40 }, duration: 300 }) },
    relayout: () => { cyRef.current?.layout({ ...LAYOUT, randomize: true }).run() },
    resize: () => { cyRef.current?.resize(); cyRef.current?.fit(undefined, 40) },
    focus: (id: string) => {
      const el = cyRef.current?.getElementById(id)
      if (el?.nonempty()) cyRef.current?.animate({ center: { eles: el }, duration: 300 })
    },
    positions: () => {
      const out: Record<string, { x: number; y: number }> = {}
      cyRef.current?.nodes().forEach((n) => { const p = n.position(); out[n.id()] = { x: Math.round(p.x), y: Math.round(p.y) } })
      return out
    },
    core: () => cyRef.current,
  }), [])

  return (
    <div
      ref={containerRef}
      className="h-full w-full touch-none"
      role="img"
      aria-label="相関図。ノードの一覧は「ノード一覧」で確認できます。"
    />
  )
}
