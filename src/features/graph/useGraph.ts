import { useCallback, useEffect, useReducer, useRef } from 'react'
import { GRAPH_CONFIG } from '../../config/graphConfig'
import { GRAPH_RELATION_PIDS } from '../../config/relations'
import { categorize, verifiedImages } from '../../services/providers/explorer'
import { getGraphRoot, getNeighbors, type Neighbor } from '../../services/providers/graph'
import { getIncomingRelations, getOutgoingRelations } from '../../services/providers/relations'
import type { CategoryId, GraphEdge, GraphNode, ImageAsset, RelationView, WikiLang } from '../../types/models'
import { mergeExpansion, nodeFromResult, pickRelationTargets, qidIndex, type MergeInput } from './graphModel'

export { nodeId } from './graphModel'

export interface GraphState {
  nodes: Record<string, GraphNode>
  edges: Record<string, GraphEdge>
  rootId?: string
  status: 'loading' | 'ready' | 'notfound' | 'error'
  error?: unknown
  /** 展開中のノード */
  expanding: string[]
  /** 他の項目からの関係（Query Service）を取得中のノード */
  incomingLoading: string[]
  /** 利用者への一時的なお知らせ（上限到達・一部取得失敗など） */
  notice?: string
  /** 展開に失敗したときのエラー */
  expandError?: unknown
  categoryFailed: boolean
  /** カテゴリー・画像の取得に失敗したノードがある */
  enrichFailed: boolean
  /** カテゴリー・画像を取得中 */
  enriching: number
  /** レイアウトを再計算するための番号（ノードが増えたら増える） */
  layoutVersion: number
}

type Action =
  | { type: 'reset' }
  | { type: 'root'; node: GraphNode }
  | { type: 'notfound' }
  | { type: 'error'; error: unknown }
  | { type: 'expand-start'; id: string }
  | { type: 'merge'; input: MergeInput; done: boolean; notice?: string }
  | { type: 'expand-error'; id: string; error: unknown }
  | { type: 'incoming-start'; id: string }
  | { type: 'incoming-end'; id: string; notice?: string }
  | { type: 'enrich-start' }
  | { type: 'enrich'; categories?: Map<string, CategoryId>; p18?: Map<string, string>; images?: Map<string, ImageAsset>; failed?: boolean; categoryFailed?: boolean; done?: boolean }
  | { type: 'hide'; id: string }
  | { type: 'unhide-all' }
  | { type: 'notice'; notice?: string }

const initial: GraphState = {
  nodes: {}, edges: {}, status: 'loading', expanding: [], incomingLoading: [],
  categoryFailed: false, enrichFailed: false, enriching: 0, layoutVersion: 0,
}

function reducer(s: GraphState, a: Action): GraphState {
  switch (a.type) {
    case 'reset':
      return initial
    case 'root':
      return { ...initial, nodes: { [a.node.id]: a.node }, rootId: a.node.id, status: 'ready', layoutVersion: s.layoutVersion + 1 }
    case 'notfound':
      return { ...initial, status: 'notfound' }
    case 'error':
      return { ...initial, status: 'error', error: a.error }
    case 'expand-start':
      return { ...s, expanding: [...s.expanding, a.id], notice: undefined, expandError: undefined }
    case 'merge': {
      const { nodes, edges, added } = mergeExpansion(s.nodes, s.edges, a.input)
      const edgesAdded = Object.keys(edges).length !== Object.keys(s.edges).length
      return {
        ...s,
        nodes,
        edges,
        expanding: a.done ? s.expanding.filter((x) => x !== a.input.fromId) : s.expanding,
        notice: a.notice ?? s.notice,
        layoutVersion: added.length || edgesAdded ? s.layoutVersion + 1 : s.layoutVersion,
      }
    }
    case 'expand-error':
      return { ...s, expanding: s.expanding.filter((x) => x !== a.id), expandError: a.error }
    case 'incoming-start':
      return { ...s, incomingLoading: [...s.incomingLoading, a.id] }
    case 'incoming-end':
      return { ...s, incomingLoading: s.incomingLoading.filter((x) => x !== a.id), notice: a.notice ?? s.notice }
    case 'enrich-start':
      return { ...s, enriching: s.enriching + 1, enrichFailed: false, categoryFailed: false }
    case 'enrich': {
      const nodes = { ...s.nodes }
      for (const [id, n] of Object.entries(nodes)) {
        const category = n.category ?? (n.qid ? a.categories?.get(n.qid) : undefined)
        const p18 = n.p18 ?? (n.qid ? a.p18?.get(n.qid) : undefined)
        // 画像の優先順位: ウィキデータ（P18）→ ウィキペディアの代表画像（要件 7.2）
        const p18Image = p18 ? a.images?.get(p18) : undefined
        const image = p18Image ?? n.image ?? (n.pageImage ? a.images?.get(n.pageImage) : undefined)
        if (category !== n.category || image !== n.image || p18 !== n.p18) nodes[id] = { ...n, category, image, p18 }
      }
      return {
        ...s,
        nodes,
        categoryFailed: s.categoryFailed || !!a.categoryFailed,
        enrichFailed: s.enrichFailed || !!a.failed,
        enriching: a.done ? Math.max(0, s.enriching - 1) : s.enriching,
      }
    }
    case 'hide': {
      const n = s.nodes[a.id]
      if (!n || n.isRoot) return s
      return { ...s, nodes: { ...s.nodes, [a.id]: { ...n, hidden: true } } }
    }
    case 'unhide-all': {
      const nodes = Object.fromEntries(Object.entries(s.nodes).map(([k, n]) => [k, n.hidden ? { ...n, hidden: false } : n]))
      return { ...s, nodes }
    }
    case 'notice':
      return { ...s, notice: a.notice }
  }
}

const graphPids = new Set(GRAPH_RELATION_PIDS)
const forGraph = (views: RelationView[]) => views.filter((v) => graphPids.has(v.relation.pid))

/**
 * 相関図の状態と操作。
 * - 中心記事を取得し、初期ノード数ぶんの関連項目を展開する
 * - 1 回の展開では、ウィキデータの関係（実線）を優先し、残りをウィキペディアの関連記事（破線）で埋める
 * - 展開は利用者の操作でのみ行う（自動で無制限に取得しない）
 * - 階層・ノード数の上限を超える展開は行わずにお知らせを出す
 */
export function useGraph(lang: WikiLang, title: string, maxNodes: number) {
  const [state, dispatch] = useReducer(reducer, initial)
  const stateRef = useRef(state)
  stateRef.current = state
  const abortRef = useRef<AbortController | null>(null)

  /**
   * カテゴリーと画像を後から取得して反映する。
   * 1) 分類＋P18（SPARQL）とウィキペディア代表画像のライセンス確認を並行して行い、
   * 2) P18 が届いたら、そのライセンスを確認して差し替える。
   */
  const enrich = useCallback(async (nodes: GraphNode[], signal: AbortSignal) => {
    const qids = [...new Set(nodes.filter((n) => n.qid && !n.category).map((n) => n.qid!))]
    const files = [...new Set(nodes.filter((n) => n.pageImage && !n.image).map((n) => n.pageImage!))]
    if (!qids.length && !files.length) return
    dispatch({ type: 'enrich-start' })
    const [cls, imgs] = await Promise.allSettled([
      qids.length ? categorize(qids, signal) : Promise.resolve(undefined),
      files.length ? verifiedImages(files, signal) : Promise.resolve(undefined),
    ])
    if (signal.aborted) return
    const classified = cls.status === 'fulfilled' ? cls.value : undefined
    const images = imgs.status === 'fulfilled' ? imgs.value : undefined
    const p18Files = classified ? [...new Set(classified.p18.values())].filter((f) => !images?.has(f)) : []
    dispatch({
      type: 'enrich',
      categories: classified?.categories,
      p18: classified?.p18,
      images,
      categoryFailed: cls.status === 'rejected',
      failed: cls.status === 'rejected' || imgs.status === 'rejected',
      done: p18Files.length === 0,
    })
    if (!p18Files.length) return
    try {
      const p18Images = await verifiedImages(p18Files, signal)
      if (!signal.aborted) dispatch({ type: 'enrich', images: p18Images, done: true })
    } catch {
      if (!signal.aborted) dispatch({ type: 'enrich', failed: true, done: true })
    }
  }, [])

  /** 反映後に追加されたノードのカテゴリー・画像を取得する */
  const mergeAndEnrich = useCallback((input: MergeInput, done: boolean, signal: AbortSignal, notice?: string) => {
    const before = new Set(Object.keys(stateRef.current.nodes))
    const { nodes } = mergeExpansion(stateRef.current.nodes, stateRef.current.edges, input)
    dispatch({ type: 'merge', input, done, notice })
    const added = Object.values(nodes).filter((n) => !before.has(n.id))
    if (added.length) void enrich(added, signal)
  }, [enrich])

  /**
   * 展開の本体。prefetched はウィキペディアの周辺記事を先に取得している場合（初期表示）に使う。
   */
  const runExpand = useCallback(async (node: GraphNode, count: number, signal: AbortSignal, prefetched?: Promise<Neighbor[]>) => {
    const s = stateRef.current
    const total = Object.keys(s.nodes).length
    const room = Math.max(0, Math.min(count, maxNodes - total))
    const wdQuota = node.qid ? Math.ceil(room * GRAPH_CONFIG.wikidataShare) : 0
    const existingTitles = new Set(Object.values(s.nodes).filter((n) => n.lang === node.lang && !n.noArticle).map((n) => n.title))

    const [outRes, wpRes] = await Promise.allSettled([
      node.qid ? getOutgoingRelations(node.qid, node.lang, signal) : Promise.resolve([] as RelationView[]),
      prefetched ?? (node.noArticle ? Promise.resolve([] as Neighbor[]) : getNeighbors(node.lang, node.title, room, existingTitles, signal)),
    ])
    if (signal.aborted) return
    if (outRes.status === 'rejected' && wpRes.status === 'rejected') throw outRes.reason

    const outViews = outRes.status === 'fulfilled' ? forGraph(outRes.value) : []
    const neighbors = wpRes.status === 'fulfilled' ? wpRes.value.filter((n) => n.title !== node.title) : []
    const existingQids = new Set(qidIndex(stateRef.current.nodes).keys())
    // ウィキペディア側が失敗した場合は、ウィキデータの関係で枠を使う
    const newItems = pickRelationTargets(outViews, existingQids, wpRes.status === 'rejected' ? room : wdQuota)
    const partial = outRes.status === 'rejected' ? 'ウィキデータの関係を取得できませんでした。ウィキペディアの関連記事だけを表示しています。'
      : wpRes.status === 'rejected' ? 'ウィキペディアの関連記事を取得できませんでした。ウィキデータの関係だけを表示しています。'
      : undefined
    mergeAndEnrich({
      fromId: node.id, lang: node.lang, views: outViews, newItems, neighbors,
      wikipediaQuota: room - newItems.length, maxNodes,
    }, true, signal, partial)

    // 他の項目からの関係（Query Service）。遅いので後から加える
    if (!node.qid) return
    const used = newItems.length + Math.min(neighbors.filter((n) => n.result).length, room - newItems.length)
    dispatch({ type: 'incoming-start', id: node.id })
    try {
      const inViews = forGraph(await getIncomingRelations(node.qid, node.lang, GRAPH_CONFIG.incomingLimit, signal, GRAPH_RELATION_PIDS))
      if (signal.aborted) return
      const qids = new Set(qidIndex(stateRef.current.nodes).keys())
      const remaining = Math.max(0, Math.min(wdQuota - newItems.length, room - used))
      const more = pickRelationTargets(inViews, qids, remaining)
      mergeAndEnrich({ fromId: node.id, lang: node.lang, views: inViews, newItems: more, maxNodes }, false, signal)
      dispatch({ type: 'incoming-end', id: node.id })
    } catch {
      if (!signal.aborted) dispatch({ type: 'incoming-end', id: node.id, notice: '他の項目からの関係（ウィキデータ）を取得できませんでした（提供元の混雑など）。' })
    }
  }, [maxNodes, mergeAndEnrich])

  const expand = useCallback(async (id: string, count: number = GRAPH_CONFIG.expandCount) => {
    const s = stateRef.current
    const node = s.nodes[id]
    const signal = abortRef.current?.signal
    if (!node || !signal || s.expanding.includes(id)) return
    if (node.depth >= GRAPH_CONFIG.maxDepth) {
      dispatch({ type: 'notice', notice: `中心から${GRAPH_CONFIG.maxDepth}階層までしか展開できません。この項目を中心にすると、さらに探索できます。` })
      return
    }
    if (maxNodes - Object.keys(s.nodes).length <= 0) {
      dispatch({ type: 'notice', notice: `表示できるノードは最大${maxNodes}件です。不要なノードを非表示にしても上限は変わらないため、別の項目を中心にしてください。` })
      return
    }
    dispatch({ type: 'expand-start', id })
    try {
      await runExpand(node, count, signal)
    } catch (error) {
      if (!signal.aborted) dispatch({ type: 'expand-error', id, error })
    }
  }, [maxNodes, runExpand])

  const load = useCallback(async () => {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    dispatch({ type: 'reset' })
    try {
      // 中心記事と、その関連記事を並行して取得する（初期表示を速くするため）
      const neighborsPromise = getNeighbors(lang, title, GRAPH_CONFIG.initialNodes, new Set([title]), ac.signal)
      neighborsPromise.catch(() => {}) // 中心記事がない場合の未処理エラーを防ぐ
      const root = await getGraphRoot(lang, title, ac.signal)
      if (ac.signal.aborted) return
      if (!root) { dispatch({ type: 'notfound' }); return }
      const rootNode = nodeFromResult(root, 0, true)
      dispatch({ type: 'root', node: rootNode })
      dispatch({ type: 'expand-start', id: rootNode.id })
      stateRef.current = { ...initial, nodes: { [rootNode.id]: rootNode }, rootId: rootNode.id, status: 'ready', expanding: [rootNode.id] }
      void enrich([rootNode], ac.signal)
      try {
        await runExpand(rootNode, GRAPH_CONFIG.initialNodes, ac.signal, neighborsPromise)
      } catch (error) {
        if (!ac.signal.aborted) dispatch({ type: 'expand-error', id: rootNode.id, error })
      }
    } catch (error) {
      if (!ac.signal.aborted) dispatch({ type: 'error', error })
    }
  }, [lang, title, enrich, runExpand])

  useEffect(() => {
    void load()
    return () => abortRef.current?.abort()
  }, [load])

  return {
    state,
    expand,
    reload: load,
    hide: (id: string) => dispatch({ type: 'hide', id }),
    /** カテゴリー・画像が取得できていないノードについて再取得する */
    retryEnrich: () => {
      const signal = abortRef.current?.signal
      if (signal) void enrich(Object.values(stateRef.current.nodes), signal)
    },
    unhideAll: () => dispatch({ type: 'unhide-all' }),
    clearNotice: () => dispatch({ type: 'notice', notice: undefined }),
  }
}
