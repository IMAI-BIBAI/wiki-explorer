// 相関図用のデータ取得。第 2 段階では Wikipedia の記事どうしの関係（リンク・類似）だけを扱う。
// Wikidata の構造化された関係（実線）は第 3 段階で追加する。

import type { SearchResult, WikiLang, WikipediaRelation } from '../../types/models'
import { fetchLinkPresence, fetchPagesByTitles, fetchSimilarTitles } from '../wikipedia/wikipedia'
import { toSearchResult } from './explorer'

/** 中心となる記事（リダイレクトを解決）。存在しなければ null */
export async function getGraphRoot(lang: WikiLang, title: string, signal?: AbortSignal): Promise<SearchResult | null> {
  const [page] = await fetchPagesByTitles(lang, [title], signal, true)
  return page ? toSearchResult(page, lang) : null
}

export interface Neighbor {
  title: string
  /** 新しく追加する記事の情報（既に相関図にある記事は undefined） */
  result?: SearchResult
  relation: WikipediaRelation
}

export function relationOf(forward: boolean, backward: boolean): WikipediaRelation {
  if (forward && backward) return 'mutual-link'
  if (forward) return 'link'
  if (backward) return 'backlink'
  return 'similar'
}

/**
 * ある記事の周辺の記事を取得する。
 * 1. 類似記事（関連度順）を候補にする
 * 2. 既に相関図にある記事は追加せず、関係線だけを返す（重複表示の防止）
 * 3. 中心記事との間のリンクの有無を調べて関係の種類を決める
 */
export async function getNeighbors(
  lang: WikiLang,
  centerTitle: string,
  limit: number,
  existingTitles: ReadonlySet<string>,
  signal?: AbortSignal,
): Promise<Neighbor[]> {
  if (limit <= 0) return []
  const candidates = await fetchSimilarTitles(lang, centerTitle, limit + 15, signal)
  const newTitles = candidates.filter((t) => !existingTitles.has(t)).slice(0, limit)
  const existingHits = candidates.filter((t) => existingTitles.has(t) && t !== centerTitle)
  const targets = [...newTitles, ...existingHits]
  if (!targets.length) return []

  const [forward, backward, pages] = await Promise.all([
    fetchLinkPresence(lang, [centerTitle], targets, signal),
    fetchLinkPresence(lang, targets, [centerTitle], signal),
    fetchPagesByTitles(lang, newTitles, signal),
  ])
  const byTitle = new Map(pages.map((p) => [p.title, toSearchResult(p, lang)]))

  const out: Neighbor[] = []
  for (const t of targets) {
    const isNew = !existingTitles.has(t)
    const result = byTitle.get(t)
    if (isNew && !result) continue // 取得できなかった記事は追加しない
    out.push({
      title: t,
      result: isNew ? result : undefined,
      relation: relationOf(forward.has(`${centerTitle}\u0000${t}`), backward.has(`${t}\u0000${centerTitle}`)),
    })
  }
  return out
}
