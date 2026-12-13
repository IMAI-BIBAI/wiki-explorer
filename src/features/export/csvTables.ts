import { getCategory } from '../../config/categories'
import type { QueryTemplate } from '../../config/queryTemplates'
import type { RankingTemplate } from '../../config/rankingTemplates'
import { SOURCES } from '../../config/sources'
import { propLabel, unifiedQuantity, type CompareCell, type CompareProp } from '../../adapters/compare'
import type { CompareItem, CompareRow, RankingRow } from '../../services/providers/compare'
import type { CellValue, QueryResultItem } from '../../services/query/runQuery'
import type { CategoryId, SearchResult, WikiLang } from '../../types/models'
import { formatFetchedAt, formatWikiTime } from '../../utils/date'
import { CSV_MISSING, type CsvCell, type CsvTable } from '../../utils/csv'

// 画面の表を CSV の表にする（要件 6.13：検索結果・比較表。条件検索・ランキングも同じ形で出す）。
// 値のない欄は空にして toCsv で「未取得」にする。推測で補わない。

export const wikipediaUrl = (lang: WikiLang, title: string) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
export const wikidataItemUrl = (qid: string) => `https://www.wikidata.org/wiki/${qid}`
const langLabel = (lang: WikiLang) => (lang === 'ja' ? '日本語版' : '英語版')
const fetchedNote = (iso: string | number) => `取得日時：${formatFetchedAt(typeof iso === 'number' ? new Date(iso).toISOString() : iso)}`

/** 検索結果。カテゴリーは判定中・判定失敗を区別して書く */
export function searchResultsTable(args: {
  query: string; lang: WikiLang; results: SearchResult[]
  categoryOf: (r: SearchResult) => CategoryId | undefined
  categoriesFailed: boolean; categoriesLoading: boolean; fetchedAt: number; filter?: CategoryId
}): CsvTable {
  const catText = (r: SearchResult): CsvCell => {
    const c = args.categoryOf(r)
    if (c) return getCategory(c).label
    if (!r.qid) return '判定できませんでした（ウィキデータの項目なし）'
    return args.categoriesFailed ? '判定できませんでした' : args.categoriesLoading ? '判定中' : CSV_MISSING
  }
  return {
    header: ['順位', '記事名', '説明', '概要', 'カテゴリー', '曖昧さ回避', 'QID', 'ウィキペディア', 'ウィキデータ'],
    rows: args.results.map((r, i) => [
      i + 1, r.title, r.description, r.extract, catText(r), r.isDisambiguation ? 'はい' : 'いいえ', r.qid,
      wikipediaUrl(r.lang, r.title), r.qid ? wikidataItemUrl(r.qid) : undefined,
    ]),
    notes: [
      `「${args.query}」の検索結果（${langLabel(args.lang)}ウィキペディア${args.filter ? `、カテゴリー：${getCategory(args.filter).label}` : ''}、読み込み済みの ${args.results.length} 件）`,
      `${SOURCES.wikipedia.attribution}・${SOURCES.wikidata.attribution}。カテゴリーはウィキデータの分類から判定したものです`,
      fetchedNote(args.fetchedAt),
    ],
  }
}

function cellParts(cell: CompareCell | undefined, prop: CompareProp): { value: CsvCell; unit?: string; time?: string; registered?: string } {
  if (!cell) return { value: undefined }
  switch (cell.kind) {
    case 'entity':
      return { value: [...cell.items.map((x) => x.label ?? x.qid), ...(cell.omitted ? [`ほか${cell.omitted}件`] : [])].join('、') }
    case 'time':
      return { value: cell.times.map(formatWikiTime).join('、') }
    case 'count':
      return { value: cell.count, unit: '件' }
    case 'quantity': {
      const u = unifiedQuantity(prop, cell.value)
      return {
        value: u.amount, unit: u.unit || undefined,
        time: cell.value.pointInTime ? formatWikiTime(cell.value.pointInTime) : '時点未登録',
        registered: u.converted ? `${cell.value.amount} ${cell.value.unitLabel ?? cell.value.unitQid}` : undefined,
      }
    }
  }
}

/** 比較表。表計算で扱いやすいよう、対象×項目を 1 行ずつ（縦長）にする */
export function compareTable(items: CompareItem[], rows: CompareRow[], fetchedAt: string, hasWorldBank: boolean): CsvTable {
  const out: CsvCell[][] = []
  items.forEach((it, i) => {
    for (const r of rows) {
      const p = cellParts(r.cells[i], r.prop)
      // 値が未取得なら単位・時点も未取得、値があって単位・時点がないものは空欄
      const extra = (v: string | undefined) => (p.value === undefined ? undefined : v ?? '')
      out.push([
        it.title ?? it.label ?? it.qid, it.qid, propLabel(r.prop), r.prop.pid,
        p.value, extra(p.unit), extra(p.time), p.registered ?? '',
        r.prop.source === 'worldbank' ? '世界銀行' : 'ウィキデータ',
      ])
    }
  })
  return {
    header: ['対象', 'QID', '項目', 'プロパティ・指標', '値', '単位', '時点', '登録値（換算前）', '情報源'],
    rows: out,
    notes: [
      `比較表（${items.length} 件）。値のない欄は「未取得」で、0 ではありません。数値は推奨ランクの値のうち時点が最も新しい値です`,
      `${SOURCES.wikidata.attribution}${hasWorldBank ? `・${SOURCES.worldbank.attribution}` : ''}`,
      fetchedNote(fetchedAt),
    ],
  }
}

function queryCellText(v: CellValue): string {
  switch (v.type) {
    case 'date': return formatWikiTime(v.time)
    case 'entity': return v.label ?? `名称未取得（${v.qid}）`
    case 'relation': return v.label
    case 'text': return v.value
  }
}

/** 条件検索の結果 */
export function queryResultsTable(t: QueryTemplate, items: QueryResultItem[], lang: WikiLang, fetchedAt: string, sparql: string): CsvTable {
  return {
    header: ['順位', '名前', 'QID', '説明', ...t.columns.map((c) => c.label), 'ウィキペディア', 'ウィキデータ'],
    rows: items.map((it, i) => [
      i + 1, it.title ?? it.label, it.qid, it.description,
      ...t.columns.map((c) => (it.cells[c.var]?.length ? it.cells[c.var].map(queryCellText).join('、') : undefined)),
      it.title ? wikipediaUrl(lang, it.title) : undefined, wikidataItemUrl(it.qid),
    ]),
    notes: [
      `条件検索：${t.title}（読み込み済みの ${items.length} 件）`,
      `${SOURCES.wikidata.attribution}。紀元前の日付と、月・年までしか分からないユリウス暦の日付は含めていません`,
      fetchedNote(fetchedAt),
      `使用した SPARQL：${sparql.replace(/\s+/g, ' ').trim()}`,
    ],
  }
}

/** 国別・地域別のランキング */
export function rankingTable(t: RankingTemplate, rows: RankingRow[], lang: WikiLang, fetchedAt: string): CsvTable {
  return {
    header: ['順位', '名前', 'QID', '値', '単位', '時点', 'ウィキペディア', 'ウィキデータ'],
    rows: rows.map((r, i) => [
      i + 1, r.title ?? r.label, r.qid, r.value, t.unitLabel, r.pointInTime ? formatWikiTime(r.pointInTime) : '時点未登録',
      r.title ? wikipediaUrl(lang, r.title) : undefined, wikidataItemUrl(r.qid),
    ]),
    notes: [
      `ランキング：${t.label}（${t.description}）`,
      `${SOURCES.wikidata.attribution}。基準年は国・地域ごとに異なります`,
      fetchedNote(fetchedAt),
    ],
  }
}
