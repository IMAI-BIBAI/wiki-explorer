// ランキングのテンプレート（国別・地域別の比較。要件 6.9）。
// SPARQL は固定の文字列で、利用者の入力は埋め込まない。

import type { UnitGroup } from '../adapters/compare'

export interface RankingTemplate {
  id: string
  label: string
  description: string
  /** 対象の条件（SPARQL のパターン。?item を使う） */
  target: string
  pid: string
  /** 数値の単位の扱い（area は正規化した値＝平方メートルを平方キロメートルに換算） */
  unitGroup: UnitGroup
  /** 正規化した値（SI 単位）を使う */
  normalized?: boolean
  /** 単位を限定する（通貨など） */
  unitFilter?: string
  /** 表示する単位 */
  unitLabel: string
  /** 表示する件数 */
  limit: number
}

const SOVEREIGN = `?item wdt:P31 wd:Q3624078 . FILTER NOT EXISTS { ?item wdt:P576 ?dissolved . }`
// 廃止された府県（P576 のあるもの）は除く
const JP_PREF = `?item wdt:P31 wd:Q50337 . FILTER NOT EXISTS { ?item wdt:P576 ?dissolved . }`

export const RANKING_TEMPLATES: RankingTemplate[] = [
  { id: 'country-population', label: '人口の多い国', description: '主権国家（Q3624078）の人口（P1082）。各国の最新の値', target: SOVEREIGN, pid: 'P1082', unitGroup: 'number', unitLabel: '人', limit: 20 },
  { id: 'country-area', label: '面積の広い国', description: '主権国家の面積（P2046）を平方キロメートルに換算', target: SOVEREIGN, pid: 'P2046', unitGroup: 'area', normalized: true, unitLabel: 'km²', limit: 20 },
  { id: 'country-gdp', label: '名目GDPの大きい国', description: '主権国家の名目国内総生産（P2131）。アメリカ合衆国ドル（Q4917）建ての値だけを使用', target: SOVEREIGN, pid: 'P2131', unitGroup: 'currency', unitFilter: 'Q4917', unitLabel: 'アメリカ合衆国ドル', limit: 20 },
  { id: 'jp-pref-population', label: '日本の都道府県の人口', description: '都道府県（Q50337）の人口（P1082）。各都道府県の最新の値', target: JP_PREF, pid: 'P1082', unitGroup: 'number', unitLabel: '人', limit: 47 },
  { id: 'jp-pref-area', label: '日本の都道府県の面積', description: '都道府県の面積（P2046）を平方キロメートルに換算', target: JP_PREF, pid: 'P2046', unitGroup: 'area', normalized: true, unitLabel: 'km²', limit: 47 },
]

export const rankingTemplate = (id: string | null | undefined) => RANKING_TEMPLATES.find((t) => t.id === id)

/** テンプレートから SPARQL を組み立てる（テンプレートの固定値だけを使う） */
export function buildRankingQuery(t: RankingTemplate): string {
  const value = t.normalized
    ? `?v wikibase:quantityNormalized ?n . ?n wikibase:quantityAmount ?amount ; wikibase:quantityUnit ?unit .`
    : `?v wikibase:quantityAmount ?amount ; wikibase:quantityUnit ?unit .`
  return `SELECT ?item ?amount ?unit ?t ?tP ?tC WHERE {
  ${t.target}
  ?item p:${t.pid} ?st . ?st a wikibase:BestRank ; psv:${t.pid} ?v .
  ${value}
  ${t.unitFilter ? `FILTER(?unit = wd:${t.unitFilter})` : ''}
  OPTIONAL { ?st pqv:P585 ?tv . ?tv wikibase:timeValue ?t ; wikibase:timePrecision ?tP ; wikibase:timeCalendarModel ?tC . }
} LIMIT 5000`
}
