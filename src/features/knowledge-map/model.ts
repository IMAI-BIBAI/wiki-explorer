import { z } from 'zod'

// 知識マップ（要件 6.5）のデータと操作。React・保存先から分離した純粋関数にする。
// 利用者が作成した情報（メモ・自分で追加した関係）は origin: 'user' とし、公開データから写したものと区別する。

export const KM_SCHEMA_VERSION = 1
export const KM_FILE_FORMAT = 'wiki-explorer-knowledge-map'
export const KM_LIMITS = { nodes: 500, edges: 2000, label: 200, edgeLabel: 100, note: 2000, title: 100 } as const

/** 色（決まった6色。文字は濃い色のまま読めるよう、塗りは薄い色にする） */
export const KM_COLORS = [
  { id: 'blue', label: '青', border: '#257de0', fill: '#dbeafe' },
  { id: 'orange', label: 'オレンジ', border: '#f47230', fill: '#ffedd5' },
  { id: 'green', label: '緑', border: '#00a888', fill: '#d1fae5' },
  { id: 'yellow', label: '黄', border: '#d28e05', fill: '#fef3c7' },
  { id: 'pink', label: 'ピンク', border: '#e24d8b', fill: '#fce7f3' },
  { id: 'gray', label: '灰', border: '#64748b', fill: '#f1f5f9' },
] as const
export type KmColor = (typeof KM_COLORS)[number]['id']
const COLOR_IDS = KM_COLORS.map((c) => c.id) as [KmColor, ...KmColor[]]
export const kmColor = (id: KmColor) => KM_COLORS.find((c) => c.id === id) ?? KM_COLORS[0]

const finite = z.number().finite()
const idStr = z.string().min(1).max(200)

export const kmNodeSchema = z.object({
  id: idStr,
  /** entity: 公開データの項目、memo: 利用者のメモ、group: グループ（他の項目を囲む） */
  kind: z.enum(['entity', 'memo', 'group']),
  label: z.string().max(KM_LIMITS.label),
  qid: z.string().regex(/^Q[1-9]\d*$/).optional(),
  lang: z.enum(['ja', 'en']).optional(),
  /** ウィキペディアの記事名（詳細画面を開くため） */
  title: z.string().max(300).optional(),
  description: z.string().max(500).optional(),
  /** 利用者のメモ */
  note: z.string().max(KM_LIMITS.note).optional(),
  color: z.enum(COLOR_IDS).catch('blue'),
  x: finite,
  y: finite,
  /** 所属するグループの ID */
  parent: idStr.optional(),
  origin: z.enum(['public', 'user']),
})

export const kmEdgeSchema = z.object({
  id: idStr,
  source: idStr,
  target: idStr,
  label: z.string().max(KM_LIMITS.edgeLabel),
  /** wikidata: ウィキデータの関係、wikipedia: 記事のリンク・類似（確定した関係ではない）、user: 利用者が追加 */
  origin: z.enum(['wikidata', 'wikipedia', 'user']),
  pid: z.string().regex(/^P[1-9]\d*$/).optional(),
  note: z.string().max(KM_LIMITS.note).optional(),
})

export const knowledgeMapSchema = z.object({
  id: idStr,
  title: z.string().max(KM_LIMITS.title),
  nodes: z.array(kmNodeSchema).max(KM_LIMITS.nodes),
  edges: z.array(kmEdgeSchema).max(KM_LIMITS.edges),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type KmNode = z.infer<typeof kmNodeSchema>
export type KmEdge = z.infer<typeof kmEdgeSchema>
export type KnowledgeMap = z.infer<typeof knowledgeMapSchema>

export const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
const now = () => new Date().toISOString()

export function createMap(title = '新しい知識マップ'): KnowledgeMap {
  const t = now()
  return { id: newId(), title: title.slice(0, KM_LIMITS.title), nodes: [], edges: [], createdAt: t, updatedAt: t }
}

const touch = (m: KnowledgeMap, patch: Partial<KnowledgeMap>): KnowledgeMap => ({ ...m, ...patch, updatedAt: now() })

export class KmLimitError extends Error {}

function assertRoom(m: KnowledgeMap) {
  if (m.nodes.length >= KM_LIMITS.nodes) throw new KmLimitError(`項目は ${KM_LIMITS.nodes} 件までです`)
}

/** 公開データの項目を追加する。同じ QID の項目が既にあれば追加せず、その ID を返す */
export function addEntityNode(m: KnowledgeMap, item: { qid: string; label?: string; description?: string; title?: string; lang?: 'ja' | 'en' }, pos: { x: number; y: number }): { map: KnowledgeMap; id: string; existed: boolean } {
  const existing = m.nodes.find((n) => n.kind === 'entity' && n.qid === item.qid)
  if (existing) return { map: m, id: existing.id, existed: true }
  assertRoom(m)
  const node: KmNode = {
    id: newId(), kind: 'entity', label: (item.label ?? item.title ?? item.qid).slice(0, KM_LIMITS.label),
    qid: item.qid, title: item.title, lang: item.lang, description: item.description?.slice(0, 500),
    color: 'blue', x: pos.x, y: pos.y, origin: 'public',
  }
  return { map: touch(m, { nodes: [...m.nodes, node] }), id: node.id, existed: false }
}

export function addMemoNode(m: KnowledgeMap, pos: { x: number; y: number }, label = 'メモ'): { map: KnowledgeMap; id: string } {
  assertRoom(m)
  const node: KmNode = { id: newId(), kind: 'memo', label, color: 'yellow', x: pos.x, y: pos.y, origin: 'user' }
  return { map: touch(m, { nodes: [...m.nodes, node] }), id: node.id }
}

export function addGroupNode(m: KnowledgeMap, pos: { x: number; y: number }, label = 'グループ'): { map: KnowledgeMap; id: string } {
  assertRoom(m)
  const node: KmNode = { id: newId(), kind: 'group', label, color: 'gray', x: pos.x, y: pos.y, origin: 'user' }
  return { map: touch(m, { nodes: [...m.nodes, node] }), id: node.id }
}

/** 利用者が関係線を追加する。自分自身への線・同じ向きの同名の線は追加しない */
export function addUserEdge(m: KnowledgeMap, source: string, target: string, label = '関係'): { map: KnowledgeMap; id?: string; reason?: string } {
  const ids = new Set(m.nodes.map((n) => n.id))
  if (!ids.has(source) || !ids.has(target)) return { map: m, reason: '項目が見つかりません' }
  if (source === target) return { map: m, reason: '同じ項目どうしはつなげません' }
  const isGroup = (id: string) => m.nodes.find((n) => n.id === id)?.kind === 'group'
  if (isGroup(source) || isGroup(target)) return { map: m, reason: 'グループには関係線をつなげません' }
  if (m.edges.some((e) => e.source === source && e.target === target && e.label === label)) return { map: m, reason: '同じ関係線が既にあります' }
  if (m.edges.length >= KM_LIMITS.edges) return { map: m, reason: `関係線は ${KM_LIMITS.edges} 本までです` }
  const edge: KmEdge = { id: newId(), source, target, label: label.slice(0, KM_LIMITS.edgeLabel), origin: 'user' }
  return { map: touch(m, { edges: [...m.edges, edge] }), id: edge.id }
}

type NodePatch = Partial<Pick<KmNode, 'label' | 'note' | 'color' | 'parent'>>

/**
 * 項目を変更する。公開データの項目の名前は変更しない（公開データと利用者の情報を混ぜないため）。
 * グループの中にグループは入れない（入れ子による循環を防ぐ）。
 */
export function updateNode(m: KnowledgeMap, id: string, patch: NodePatch): KnowledgeMap {
  const node = m.nodes.find((n) => n.id === id)
  if (!node) return m
  const next: KmNode = { ...node }
  if (patch.label !== undefined && node.kind !== 'entity') next.label = patch.label.slice(0, KM_LIMITS.label)
  if (patch.note !== undefined) next.note = patch.note.slice(0, KM_LIMITS.note) || undefined
  if (patch.color !== undefined) next.color = patch.color
  if ('parent' in patch) {
    const parent = patch.parent ? m.nodes.find((n) => n.id === patch.parent) : undefined
    next.parent = node.kind !== 'group' && parent?.kind === 'group' ? parent.id : undefined
  }
  return touch(m, { nodes: m.nodes.map((n) => (n.id === id ? next : n)) })
}

/** 利用者が追加した関係線の名前とメモを変更する（公開データの関係線は名前を変えない） */
export function updateEdge(m: KnowledgeMap, id: string, patch: Partial<Pick<KmEdge, 'label' | 'note'>>): KnowledgeMap {
  return touch(m, {
    edges: m.edges.map((e) => {
      if (e.id !== id) return e
      return {
        ...e,
        label: patch.label !== undefined && e.origin === 'user' ? patch.label.slice(0, KM_LIMITS.edgeLabel) : e.label,
        note: patch.note !== undefined ? patch.note.slice(0, KM_LIMITS.note) || undefined : e.note,
      }
    }),
  })
}

export function moveNodes(m: KnowledgeMap, moves: Array<{ id: string; x: number; y: number }>): KnowledgeMap {
  if (!moves.length) return m
  const at = new Map(moves.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => [p.id, p]))
  return touch(m, { nodes: m.nodes.map((n) => (at.has(n.id) ? { ...n, x: at.get(n.id)!.x, y: at.get(n.id)!.y } : n)) })
}

/** 項目を削除する（つながる関係線も削除し、グループを消したら中の項目はグループから外す） */
export function removeNode(m: KnowledgeMap, id: string): KnowledgeMap {
  return touch(m, {
    nodes: m.nodes.filter((n) => n.id !== id).map((n) => (n.parent === id ? { ...n, parent: undefined } : n)),
    edges: m.edges.filter((e) => e.source !== id && e.target !== id),
  })
}

export function removeEdge(m: KnowledgeMap, id: string): KnowledgeMap {
  return touch(m, { edges: m.edges.filter((e) => e.id !== id) })
}

export function renameMap(m: KnowledgeMap, title: string): KnowledgeMap {
  return touch(m, { title: title.slice(0, KM_LIMITS.title) })
}

// ---- 相関図から作る ----

export interface GraphSnapshotNode { id: string; title: string; qid?: string; description?: string; lang: 'ja' | 'en'; noArticle?: boolean }
export interface GraphSnapshotEdge { id: string; source: string; target: string; label: string; kind: 'wikidata' | 'wikipedia' | 'user'; pid?: string }

/** 相関図に表示中の項目と関係を写して知識マップを作る（関係の種類＝情報源はそのまま残す） */
export function mapFromGraph(title: string, nodes: GraphSnapshotNode[], edges: GraphSnapshotEdge[], positions: Record<string, { x: number; y: number }>): KnowledgeMap {
  const m = createMap(title)
  const idOf = new Map<string, string>()
  const kmNodes: KmNode[] = nodes.slice(0, KM_LIMITS.nodes).map((n, i) => {
    const id = newId()
    idOf.set(n.id, id)
    const p = positions[n.id] ?? { x: (i % 8) * 160, y: Math.floor(i / 8) * 120 }
    return {
      id, kind: 'entity', label: n.title.slice(0, KM_LIMITS.label), qid: n.qid && /^Q[1-9]\d*$/.test(n.qid) ? n.qid : undefined,
      title: n.noArticle ? undefined : n.title, lang: n.lang, description: n.description?.slice(0, 500),
      color: 'blue', x: p.x, y: p.y, origin: 'public',
    }
  })
  const kmEdges: KmEdge[] = []
  for (const e of edges) {
    const source = idOf.get(e.source)
    const target = idOf.get(e.target)
    if (!source || !target || source === target || kmEdges.length >= KM_LIMITS.edges) continue
    kmEdges.push({ id: newId(), source, target, label: e.label.slice(0, KM_LIMITS.edgeLabel), origin: e.kind, pid: e.pid && /^P[1-9]\d*$/.test(e.pid) ? e.pid : undefined })
  }
  return { ...m, nodes: kmNodes, edges: kmEdges }
}

// ---- JSON の書き出し・読み込み ----

export const KM_ATTRIBUTION = '公開データの出典：ウィキデータ（CC0）・ウィキペディア（CC BY-SA 4.0）。メモと「自分で追加」の関係線は利用者が作成した情報です。'

export function exportMapFile(m: KnowledgeMap) {
  return { format: KM_FILE_FORMAT, schemaVersion: KM_SCHEMA_VERSION, exportedAt: now(), attribution: KM_ATTRIBUTION, map: m }
}

const fileSchema = z.object({
  format: z.literal(KM_FILE_FORMAT),
  schemaVersion: z.number().int(),
  map: z.unknown(),
})

/**
 * 保存・読み込んだマップの整合性をそろえる（存在しない項目への関係線・グループ以外への所属・重複 ID を取り除く）。
 */
export function sanitizeMap(m: KnowledgeMap): KnowledgeMap {
  const seen = new Set<string>()
  const nodes = m.nodes.filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)))
  const groups = new Set(nodes.filter((n) => n.kind === 'group').map((n) => n.id))
  const ids = new Set(nodes.map((n) => n.id))
  const edgeSeen = new Set<string>()
  return {
    ...m,
    nodes: nodes.map((n) => (n.parent && (!groups.has(n.parent) || n.kind === 'group') ? { ...n, parent: undefined } : n)),
    edges: m.edges.filter((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target && !groups.has(e.source) && !groups.has(e.target)
      && (edgeSeen.has(e.id) ? false : (edgeSeen.add(e.id), true))),
  }
}

export type ParseResult = { ok: true; map: KnowledgeMap } | { ok: false; error: string }

/** 書き出したファイルを読み込む。形式とバージョンを確かめ、新しい ID の別のマップとして返す */
export function parseMapFile(text: string): ParseResult {
  let json: unknown
  try { json = JSON.parse(text) } catch { return { ok: false, error: 'JSON として読み込めません' } }
  const file = fileSchema.safeParse(json)
  if (!file.success) return { ok: false, error: 'Wiki Explorer の知識マップのファイルではありません' }
  if (file.data.schemaVersion > KM_SCHEMA_VERSION) return { ok: false, error: 'このサイトより新しい形式のファイルです' }
  const map = knowledgeMapSchema.safeParse(file.data.map)
  if (!map.success) return { ok: false, error: `ファイルの内容が正しくありません（${map.error.issues[0]?.path.join('.') || '形式'}）` }
  return { ok: true, map: { ...sanitizeMap(map.data), id: newId(), updatedAt: now() } }
}
