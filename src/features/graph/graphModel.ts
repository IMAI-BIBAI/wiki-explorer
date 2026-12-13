// 相関図のノード・関係線を作る純粋関数（テストしやすいよう React から分離）

import { RELATION_LABELS } from '../../config/graphConfig'
import { GRAPH_RELATION_PIDS, RELATION_PROPS } from '../../config/relations'
import type { Neighbor } from '../../services/providers/graph'
import type { GraphEdge, GraphNode, RelatedItem, Relation, RelationView, SearchResult, WikiLang, WikipediaRelation } from '../../types/models'

export const nodeId = (lang: WikiLang, title: string) => `${lang}:${title}`
export const wikidataNodeId = (qid: string) => `wd:${qid}`

export function nodeFromResult(r: SearchResult, depth: number, isRoot: boolean): GraphNode {
  return {
    id: nodeId(r.lang, r.title),
    lang: r.lang,
    title: r.title,
    qid: r.qid,
    description: r.description,
    extract: r.extract,
    pageImage: r.pageImage,
    category: r.qid ? undefined : 'other',
    depth,
    isRoot,
    expanded: false,
    hidden: false,
  }
}

/** ウィキデータの項目からノードを作る。表示中の言語の記事がなければ "wd:Q…" のノードにする */
export function nodeFromItem(item: RelatedItem, lang: WikiLang, depth: number): GraphNode {
  return {
    id: item.title ? nodeId(lang, item.title) : wikidataNodeId(item.qid),
    lang,
    title: item.title ?? item.label ?? item.qid,
    noArticle: !item.title,
    qid: item.qid,
    description: item.description,
    depth,
    isRoot: false,
    expanded: false,
    hidden: false,
  }
}

/** 同じ 2 ノード間の Wikipedia の関係は 1 本にまとめ、強いほうを残す */
const STRENGTH: Record<WikipediaRelation, number> = { 'mutual-link': 3, link: 2, backlink: 2, similar: 1 }

export const wikipediaEdgeId = (a: string, b: string) => [a, b].sort().join('\u0001')
export const wikidataEdgeId = (r: Relation) => `wd\u0001${r.statementId ?? `${r.subject}|${r.pid}|${r.object}`}`

export function upsertWikipediaEdge(edges: Record<string, GraphEdge>, from: string, to: string, relation: WikipediaRelation) {
  const key = wikipediaEdgeId(from, to)
  const prev = edges[key]
  if (!prev || STRENGTH[relation] > STRENGTH[prev.relation ?? 'similar']) {
    edges[key] = { id: key, source: from, target: to, kind: 'wikipedia', relation, label: RELATION_LABELS[relation].label }
  }
}

/** ノードの検索用の索引（QID → ノード ID） */
export function qidIndex(nodes: Record<string, GraphNode>): Map<string, string> {
  const m = new Map<string, string>()
  for (const n of Object.values(nodes)) if (n.qid && !m.has(n.qid)) m.set(n.qid, n.id)
  return m
}

/**
 * 関係の一覧から、新しく相関図に加える相手を選ぶ。
 * - 既に相関図にある項目は選ばない（重複表示の防止）
 * - 1 種類の関係（受賞・出演者など）に偏らないよう、関係の種類ごとに順番に 1 件ずつ選ぶ
 * - 同じ種類の中では、記事がある項目・推奨ランクを先にする
 */
export function pickRelationTargets(views: RelationView[], existingQids: ReadonlySet<string>, quota: number): RelatedItem[] {
  if (quota <= 0) return []
  const byPid = new Map<string, RelationView[]>()
  for (const pid of GRAPH_RELATION_PIDS) byPid.set(pid, [])
  for (const v of views) byPid.get(v.relation.pid)?.push(v)
  for (const list of byPid.values()) {
    list.sort((a, b) => Number(!!b.other.title) - Number(!!a.other.title)
      || (a.relation.rank === b.relation.rank ? 0 : a.relation.rank === 'preferred' ? -1 : 1))
  }
  const picked: RelatedItem[] = []
  const taken = new Set(existingQids)
  const queues = [...byPid.values()].filter((l) => l.length > 0)
  while (picked.length < quota && queues.some((q) => q.length)) {
    for (const q of queues) {
      while (q.length) {
        const v = q.shift()!
        if (taken.has(v.other.qid)) continue
        taken.add(v.other.qid)
        picked.push(v.other)
        break
      }
      if (picked.length >= quota) break
    }
  }
  return picked
}

export interface MergeInput {
  /** 展開元のノード */
  fromId: string
  lang: WikiLang
  /** ウィキデータの関係（相関図用の PID に限る） */
  views?: RelationView[]
  /** 新しく加えるウィキデータの項目 */
  newItems?: RelatedItem[]
  /** ウィキペディアの周辺記事 */
  neighbors?: Neighbor[]
  /** 新しく加えるウィキペディアの記事の上限 */
  wikipediaQuota?: number
  /** 全体のノード上限 */
  maxNodes: number
}

/**
 * 展開結果を相関図に反映する（新しいオブジェクトを返す）。
 * 関係線は、両端のノードが相関図にある関係だけを加える。
 */
export function mergeExpansion(
  nodesIn: Record<string, GraphNode>,
  edgesIn: Record<string, GraphEdge>,
  m: MergeInput,
): { nodes: Record<string, GraphNode>; edges: Record<string, GraphEdge>; added: string[] } {
  const parent = nodesIn[m.fromId]
  if (!parent) return { nodes: nodesIn, edges: edgesIn, added: [] }
  const nodes = { ...nodesIn }
  const edges = { ...edgesIn }
  const added: string[] = []
  const index = qidIndex(nodes)
  const room = () => m.maxNodes - Object.keys(nodes).length

  const addNode = (n: GraphNode) => {
    if (nodes[n.id] || (n.qid && index.has(n.qid)) || room() <= 0) return
    nodes[n.id] = n
    if (n.qid) index.set(n.qid, n.id)
    added.push(n.id)
  }

  // ウィキデータの項目
  for (const item of m.newItems ?? []) addNode(nodeFromItem(item, m.lang, parent.depth + 1))
  const parentQid = parent.qid
  for (const v of m.views ?? []) {
    const prop = RELATION_PROPS.get(v.relation.pid)
    if (!prop || !parentQid) continue
    const otherId = index.get(v.other.qid)
    if (!otherId) continue
    const r = v.relation
    const subjectId = r.subject === parentQid ? parent.id : otherId
    const objectId = r.object === parentQid ? parent.id : otherId
    if (subjectId === objectId) continue
    const id = wikidataEdgeId(r)
    // 同じ 2 項目の同じ種類の関係（例: A の子が B と、B の父が A）は、両方の項目に登録されていることが多い。
    // 図が読みにくくなるので、最初に見つかった 1 本だけを表示する（両方の文は詳細画面で確認できる）
    const pair = wikipediaEdgeId(subjectId, objectId)
    if (!edges[id] && Object.values(edges).some((e) => e.kind === 'wikidata' && e.group === prop.group && wikipediaEdgeId(e.source, e.target) === pair)) continue
    edges[id] = { id, source: subjectId, target: objectId, kind: 'wikidata', wikidata: r, group: prop.group, label: prop.label }
  }

  // ウィキペディアの周辺記事
  let wpAdded = 0
  for (const n of m.neighbors ?? []) {
    let id = nodeId(m.lang, n.title)
    if (n.result) {
      const existing = n.result.qid ? index.get(n.result.qid) : undefined
      if (existing) id = existing
      else if (!nodes[id] && wpAdded < (m.wikipediaQuota ?? Infinity)) {
        const before = added.length
        addNode(nodeFromResult(n.result, parent.depth + 1, false))
        if (added.length > before) wpAdded++
      }
    }
    if (!nodes[id] || id === m.fromId) continue
    upsertWikipediaEdge(edges, m.fromId, id, n.relation)
  }

  nodes[m.fromId] = { ...nodes[m.fromId], expanded: true }
  return { nodes, edges, added }
}

/** 選択中のノードから見た関係線の名前（Wikidata は向きに応じて逆向きの名前にする） */
export function edgeLabelFrom(e: GraphEdge, nodeIdFrom: string): string {
  if (e.kind !== 'wikidata' || !e.wikidata) return e.label
  const p = RELATION_PROPS.get(e.wikidata.pid)
  if (!p) return e.label
  return e.source === nodeIdFrom ? p.label : p.inverse
}
