// ウィキデータの構造化された関係を、画面に渡す形式（RelationView）にする。

import { extractRelations, sourceQids } from '../../adapters/relations'
import { ALL_RELATION_PIDS, RELATION_GROUPS, RELATION_PROPS } from '../../config/relations'
import type { RelatedItem, Relation, RelationView, WikiLang } from '../../types/models'
import { wikiTimeSortKey } from '../../utils/date'
import { fetchEntity, fetchIncomingRelations, fetchItems, fetchLabels, isQid } from '../wikidata/wikidata'
import type { RawEntity } from '../wikidata/schemas'

const GROUP_ORDER = new Map(RELATION_GROUPS.map((g, i) => [g.id, i]))
const PID_ORDER = new Map(ALL_RELATION_PIDS.map((p, i) => [p, i]))

export function sortRelationViews(views: RelationView[]): RelationView[] {
  const timeKey = (v: RelationView) => {
    const t = v.relation.start ?? v.relation.pointInTime
    return t ? wikiTimeSortKey(t) : Number.MAX_SAFE_INTEGER
  }
  return [...views].sort((a, b) =>
    (GROUP_ORDER.get(a.group) ?? 99) - (GROUP_ORDER.get(b.group) ?? 99)
    || (PID_ORDER.get(a.relation.pid) ?? 999) - (PID_ORDER.get(b.relation.pid) ?? 999)
    || a.direction.localeCompare(b.direction)
    || (a.relation.rank === b.relation.rank ? 0 : a.relation.rank === 'preferred' ? -1 : 1)
    || timeKey(a) - timeKey(b))
}

/** 関係の一覧に、相手の名称・記事名と出典の名称を付ける */
export async function toRelationViews(base: string, relations: Relation[], lang: WikiLang, signal?: AbortSignal): Promise<RelationView[]> {
  const others = relations.map((r) => (r.subject === base ? r.object : r.subject))
  const [items, sourceLabels] = await Promise.all([
    fetchItems(others, lang, signal),
    sourceQids(relations).length ? fetchLabels(sourceQids(relations), signal).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>()),
  ])
  const views: RelationView[] = []
  for (const r of relations) {
    const prop = RELATION_PROPS.get(r.pid)
    if (!prop) continue
    const direction = r.subject === base ? 'out' : 'in'
    const otherQid = direction === 'out' ? r.object : r.subject
    const other: RelatedItem = items.get(otherQid) ?? { qid: otherQid }
    const sources = r.sources?.map((s) => ({
      ...s,
      statedIn: s.statedIn && { ...s.statedIn, label: sourceLabels.get(s.statedIn.qid) },
      importedFrom: s.importedFrom && { ...s.importedFrom, label: sourceLabels.get(s.importedFrom.qid) },
    }))
    views.push({
      relation: { ...r, sources },
      direction,
      label: direction === 'out' ? prop.label : prop.inverse,
      group: prop.group,
      other,
    })
  }
  return sortRelationViews(views)
}

/** この項目が主語の関係（項目の文から取得。出典の内容も含む） */
export async function getOutgoingRelations(qid: string, lang: WikiLang, signal?: AbortSignal, raw?: RawEntity): Promise<RelationView[]> {
  if (!isQid(qid)) return []
  const entity = raw ?? (await fetchEntity(qid, signal))
  if (!entity) return []
  return toRelationViews(qid, extractRelations(entity), lang, signal)
}

/** 他の項目からこの項目への関係（Query Service で取得。応答が遅いことがある） */
export async function getIncomingRelations(qid: string, lang: WikiLang, limit: number, signal?: AbortSignal, pids: readonly string[] = ALL_RELATION_PIDS): Promise<RelationView[]> {
  if (!isQid(qid)) return []
  const relations = await fetchIncomingRelations(qid, pids, limit, signal)
  return toRelationViews(qid, relations, lang, signal)
}
