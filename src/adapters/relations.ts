import { ALL_RELATION_PIDS, RELATION_PROPS } from '../config/relations'
import type { RawEntity, RawReference, RawSnak, RawStatement } from '../services/wikidata/schemas'
import type { Relation, RelationSource, WikiTime } from '../types/models'
import { parseWikiTime } from '../utils/date'

const QID = /^Q[1-9]\d*$/

const entityIdOf = (snak: RawSnak | undefined): string | undefined => {
  if (!snak || snak.snaktype !== 'value' || snak.datavalue?.type !== 'wikibase-entityid') return undefined
  const v = snak.datavalue.value as { id?: unknown }
  return typeof v?.id === 'string' && QID.test(v.id) ? v.id : undefined
}

const timeOf = (snak: RawSnak | undefined): WikiTime | undefined =>
  snak?.snaktype === 'value' && snak.datavalue?.type === 'time' ? parseWikiTime(snak.datavalue.value) : undefined

const qualifierTime = (st: RawStatement, pid: string) => timeOf(st.qualifiers?.[pid]?.[0])

/** 参照（references）を出典情報にする。内容のない参照は除く */
export function parseReferences(refs: RawReference[] | undefined): RelationSource[] {
  const out: RelationSource[] = []
  for (const r of refs ?? []) {
    const s = r.snaks ?? {}
    const statedIn = entityIdOf(s.P248?.[0])
    const importedFrom = entityIdOf(s.P143?.[0])
    const urlSnak = s.P854?.[0]
    const url = urlSnak?.snaktype === 'value' && typeof urlSnak.datavalue?.value === 'string' ? urlSnak.datavalue.value : undefined
    const source: RelationSource = {
      statedIn: statedIn ? { qid: statedIn } : undefined,
      importedFrom: importedFrom ? { qid: importedFrom } : undefined,
      url,
      retrieved: timeOf(s.P813?.[0]),
    }
    if (source.statedIn || source.importedFrom || source.url) out.push(source)
  }
  return out
}

/**
 * エンティティの文から、関係として扱うプロパティの文を取り出す（基準の項目が主語の向き）。
 * - 非推奨（deprecated）は使わない
 * - 推奨（preferred）がある場合も、関係は複数あり得る（子・受賞など）ため通常ランクも残す
 * - 値が「不明」「なし」の文は使わない（推測で補わない）
 */
export function extractRelations(entity: RawEntity, pids: readonly string[] = ALL_RELATION_PIDS): Relation[] {
  const out: Relation[] = []
  for (const pid of pids) {
    if (!RELATION_PROPS.has(pid)) continue
    for (const st of entity.claims?.[pid] ?? []) {
      if (st.rank === 'deprecated') continue
      const object = entityIdOf(st.mainsnak)
      if (!object || object === entity.id) continue
      const sources = parseReferences(st.references)
      out.push({
        statementId: st.id,
        subject: entity.id,
        pid,
        object,
        rank: st.rank === 'preferred' ? 'preferred' : 'normal',
        start: qualifierTime(st, 'P580'),
        end: qualifierTime(st, 'P582'),
        pointInTime: qualifierTime(st, 'P585'),
        sources,
        referenceCount: st.references?.length ?? 0,
      })
    }
  }
  return out
}

/** 出典の資料・移入元の QID（名称の取得用） */
export function sourceQids(relations: Relation[]): string[] {
  const s = new Set<string>()
  for (const r of relations) for (const src of r.sources ?? []) {
    if (src.statedIn) s.add(src.statedIn.qid)
    if (src.importedFrom) s.add(src.importedFrom.qid)
  }
  return [...s]
}

/** ウィキデータ上で文を確認できる URL（文 ID がなければ項目のページ） */
export function statementUrl(r: Relation): string {
  const base = `https://www.wikidata.org/wiki/${r.subject}`
  return r.statementId ? `${base}#${encodeURIComponent(r.statementId)}` : `${base}#${r.pid}`
}
