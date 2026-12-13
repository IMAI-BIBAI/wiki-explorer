import type { QueryTemplate } from '../../config/queryTemplates'
import { RELATION_PROPS } from '../../config/relations'
import type { WikiLang, WikiTime } from '../../types/models'
import { parseSparqlTime, runSparql } from '../wikidata/wikidata'
import { buildQuery, PAGE_SIZE, type QueryValues } from './sparqlBuilder'

export type CellValue =
  | { type: 'date'; time: WikiTime }
  | { type: 'entity'; qid: string; label?: string }
  | { type: 'relation'; label: string; pid: string }
  | { type: 'text'; value: string }

export interface QueryResultItem {
  /** 一覧での識別キー（通常は QID。行ごとに表示するテンプレートでは行のキー） */
  key: string
  qid: string
  label?: string
  description?: string
  /** 表示中の言語の記事名（なければ undefined） */
  title?: string
  /** 記事がある言語の数（ウィキメディアのサイト数。並べ替えの目安） */
  sitelinks?: number
  /** 画像（P18）のファイル名。表示前に Commons でライセンスを確認する */
  imageFile?: string
  cells: Record<string, CellValue[]>
}

export interface QueryResultPage {
  items: QueryResultItem[]
  hasMore: boolean
  nextOffset?: number
  query: string
  fetchedAt: string
}

/** 条件検索は時間がかかることがあるため、Query Service の上限（60 秒）に近い時間まで待つ */
export const QUERY_TIMEOUT_MS = 58_000

const qidOf = (uri?: string) => uri?.match(/\/entity\/(Q\d+)$/)?.[1]
const fileOf = (uri?: string) => {
  const m = uri?.match(/Special:FilePath\/(.+)$/)
  return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : undefined
}

/** 同じ値は 1 つにまとめる（関係は表示名が同じなら同じ事実とみなす: A の子 B と B の父 A） */
const sameCell = (a: CellValue, b: CellValue) =>
  a.type === 'relation' && b.type === 'relation' ? a.label === b.label : JSON.stringify(a) === JSON.stringify(b)

export async function runTemplateQuery(
  t: QueryTemplate, values: QueryValues, lang: WikiLang, offset: number, signal?: AbortSignal,
): Promise<QueryResultPage> {
  const { query, limit } = buildQuery(t, values, offset, PAGE_SIZE)
  const rows = await runSparql(query, signal, QUERY_TIMEOUT_MS)
  const innerCols = t.columns.filter((c) => c.inner)

  const items = new Map<string, QueryResultItem>()
  /** inner の 1 行に相当するキー（件数の判定用） */
  const innerKeys: string[] = []
  for (const b of rows) {
    const qid = qidOf(b.item?.value)
    if (!qid) continue
    const key = [qid, ...innerCols.map((c) => b[c.var]?.value ?? '')].join('|')
    if (!innerKeys.includes(key)) innerKeys.push(key)
    if (innerKeys.indexOf(key) >= limit) continue // 次のページの分
    const itemKey = t.rowPerResult ? `${key}@${offset}` : qid
    let item = items.get(itemKey)
    if (!item) {
      const label = b.itemLabel?.value
      item = {
        key: itemKey,
        qid,
        // ラベルがない項目は Query Service が QID を返すので、名称未取得として扱う
        label: label && label !== qid ? label : undefined,
        description: b.itemDescription?.value,
        title: (lang === 'ja' ? b.jaTitle : b.enTitle)?.value,
        sitelinks: b.sl ? Number(b.sl.value) : undefined,
        imageFile: fileOf(b.img?.value),
        cells: {},
      }
      items.set(itemKey, item)
    }
    for (const c of t.columns) {
      let cell: CellValue | undefined
      if (c.type === 'date') {
        const time = parseSparqlTime(b[c.var]?.value, b[`${c.var}P`]?.value, b[`${c.var}C`]?.value)
        if (time) cell = { type: 'date', time }
      } else if (c.type === 'entity') {
        const q = qidOf(b[c.var]?.value)
        const l = b[`${c.var}Label`]?.value
        if (q) cell = { type: 'entity', qid: q, label: l && l !== q ? l : undefined }
      } else if (c.type === 'relation') {
        const pid = b[c.var]?.value.match(/\/entity\/(P\d+)$/)?.[1]
        const prop = pid ? RELATION_PROPS.get(pid) : undefined
        // dir=out は「基準の人物の◯◯が、この人物」なので表示名をそのまま使う
        if (pid && prop) cell = { type: 'relation', pid, label: b.dir?.value === 'in' ? prop.inverse : prop.label }
      } else if (b[c.var]?.value) {
        cell = { type: 'text', value: b[c.var].value }
      }
      if (!cell) continue
      const list = (item.cells[c.var] ??= [])
      if (!list.some((x) => sameCell(x, cell!))) list.push(cell)
    }
  }
  const hasMore = innerKeys.length > limit
  return {
    items: [...items.values()],
    hasMore,
    nextOffset: hasMore ? offset + limit : undefined,
    query,
    fetchedAt: new Date().toISOString(),
  }
}
