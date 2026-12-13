// 比較表・グラフのデータを集める（複数の項目のウィキデータ → 比較の共通形式）。

import { COMPARE_PROPS, extractCell, quantitySeries, UNIT_TABLE, type CompareCell, type CompareProp, type SeriesPoint } from '../../adapters/compare'
import { extractExternalIds } from '../../adapters/externalIds'
import { latestValue, seriesOf, wbPropOf, WB_INDICATORS } from '../../adapters/worldbank'
import { buildRankingQuery, type RankingTemplate } from '../../config/rankingTemplates'
import { fetchCountryIndicators, isIso3, type CountryIndicators } from '../worldbank/worldbank'
import type { WikiLang, WikiTime } from '../../types/models'
import { wikiTimeSortKey } from '../../utils/date'
import type { RawEntity } from '../wikidata/schemas'
import { fetchEntities, fetchItems, fetchLabels, isQid, parseSparqlTime, runSparql } from '../wikidata/wikidata'

export interface CompareItem {
  qid: string
  label?: string
  description?: string
  /** 表示中の言語のウィキペディア記事名 */
  title?: string
}

export interface CompareRow {
  prop: CompareProp
  /** 対象ごとの値（items と同じ順）。未取得は undefined */
  cells: Array<CompareCell | undefined>
  /** 時系列の推移（数値の項目で、時点付きの値が 2 つ以上ある対象のみ）。キーは単位のキー */
  series?: Array<{ key?: string; points: SeriesPoint[] }>
}

export interface ComparisonData {
  items: CompareItem[]
  /** どの対象にも値がない項目は含めない */
  rows: CompareRow[]
  /** 取得できなかった QID（削除された項目など） */
  missing: string[]
  /** 対象ごとの国コード（items と同じ順。ウィキデータの P298。なければ undefined） */
  iso3s: Array<string | undefined>
  fetchedAt: string
}

export interface RankingRow {
  qid: string
  label?: string
  title?: string
  /** 表示する単位に換算した値 */
  value: number
  pointInTime?: WikiTime
}

export interface RankingData {
  template: RankingTemplate
  rows: RankingRow[]
  query: string
  fetchedAt: string
}

/** ランキングのテンプレートを実行する。項目ごとに最新の時点の値を 1 つ選ぶ */
export async function getRanking(t: RankingTemplate, lang: WikiLang, signal?: AbortSignal): Promise<RankingData> {
  const query = buildRankingQuery(t)
  const rows = await runSparql(query, signal, 60_000)
  const best = new Map<string, { value: number; time?: WikiTime }>()
  for (const b of rows) {
    const qid = b.item?.value.match(/\/entity\/(Q\d+)$/)?.[1]
    const amount = Number(b.amount?.value)
    if (!qid || !Number.isFinite(amount)) continue
    let value = amount
    if (t.unitGroup === 'area') {
      const unit = b.unit?.value.match(/\/entity\/(Q\d+)$/)?.[1] ?? ''
      const factor = UNIT_TABLE.area.units[unit]
      if (factor === undefined) continue // 換算できない単位は使わない
      value = amount * factor
    }
    const time = parseSparqlTime(b.t?.value, b.tP?.value, b.tC?.value)
    const cur = best.get(qid)
    const newer = !cur || (time && (!cur.time || wikiTimeSortKey(time) > wikiTimeSortKey(cur.time)))
    if (newer) best.set(qid, { value, time })
  }
  const sorted = [...best].sort((a, b) => b[1].value - a[1].value).slice(0, t.limit)
  const items = await fetchItems(sorted.map(([q]) => q), lang, signal).catch(() => new Map())
  return {
    template: t,
    rows: sorted.map(([qid, v]) => ({ qid, label: items.get(qid)?.label, title: items.get(qid)?.title, value: v.value, pointInTime: v.time })),
    query,
    fetchedAt: new Date().toISOString(),
  }
}

export async function getComparison(qids: string[], lang: WikiLang, signal?: AbortSignal): Promise<ComparisonData> {
  const ids = [...new Set(qids.filter(isQid))]
  const entities = await fetchEntities(ids, lang, signal)
  const other = lang === 'ja' ? 'en' : 'ja'
  const present = ids.filter((q) => entities.has(q))
  const list: RawEntity[] = present.map((q) => entities.get(q)!)

  const items: CompareItem[] = list.map((e) => ({
    qid: e.id,
    label: e.labels?.[lang]?.value ?? e.labels?.[other]?.value,
    description: e.descriptions?.[lang]?.value ?? e.descriptions?.[other]?.value,
    title: e.sitelinks?.[`${lang}wiki`]?.title,
  }))

  const rows: CompareRow[] = []
  for (const prop of COMPARE_PROPS) {
    const cells = list.map((e) => extractCell(e, prop))
    if (cells.every((c) => !c)) continue
    const row: CompareRow = { prop, cells }
    if (prop.kind === 'quantity') {
      row.series = list.map((e, i) => {
        const c = cells[i]
        const key = c?.kind === 'quantity' ? c.value.comparableKey : undefined
        return { key, points: key !== undefined ? quantitySeries(e.claims?.[prop.pid], prop.unitGroup ?? 'number', key) : [] }
      })
    }
    rows.push(row)
  }

  // 値に出てくる項目（出身地・賞など）と単位の名称
  const refs = new Set<string>()
  for (const r of rows) for (const c of r.cells) {
    if (c?.kind === 'entity' || c?.kind === 'count') c.items.forEach((x) => refs.add(x.qid))
    if (c?.kind === 'quantity' && c.value.unitQid) refs.add(c.value.unitQid)
  }
  const labels = refs.size ? await fetchLabels([...refs], signal).catch(() => new Map<string, string>()) : new Map<string, string>()
  for (const r of rows) {
    r.cells = r.cells.map((c) => {
      if (!c) return c
      if (c.kind === 'entity' || c.kind === 'count') return { ...c, items: c.items.map((x) => ({ ...x, label: labels.get(x.qid) })) }
      if (c.kind === 'quantity') return { ...c, value: { ...c.value, unitLabel: c.value.unitQid ? labels.get(c.value.unitQid) : undefined } }
      return c
    })
  }

  // 世界銀行の統計は応答が遅いことがあるため、ここでは国コード（P298）だけを返し、画面側で別に取得する
  const iso3s = list.map((e) => extractExternalIds(e).iso3)
  return { items, rows, missing: ids.filter((q) => !entities.has(q)), iso3s, fetchedAt: new Date().toISOString() }
}

export interface WorldBankRows {
  rows: CompareRow[]
  /** 取得できなかった国コード */
  failed: string[]
  fetchedAt: string
}

/**
 * 比較する対象の世界銀行の指標を行にする（iso3s は対象と同じ順。国コードのない対象は undefined）。
 * 国ごとに 1 回問い合わせる。値のない国・年は未取得のまま。
 */
export async function getWorldBankRows(iso3s: Array<string | undefined>, signal?: AbortSignal): Promise<WorldBankRows> {
  const codes = [...new Set(iso3s.filter((c): c is string => !!c && isIso3(c)))]
  const ids = WB_INDICATORS.map((i) => i.id)
  const results = new Map<string, CountryIndicators | undefined>()
  await Promise.all(codes.map((c) => fetchCountryIndicators(c, ids, signal).then((d) => results.set(c, d), () => results.set(c, undefined))))
  if (signal?.aborted) throw signal.reason
  const rows: CompareRow[] = []
  for (const ind of WB_INDICATORS) {
    const obs = iso3s.map((c) => (c ? results.get(c)?.byIndicator.get(ind.id) : undefined))
    const cells: Array<CompareCell | undefined> = obs.map((o) => {
      const value = latestValue(ind, o)
      return value ? { kind: 'quantity', value } : undefined
    })
    if (cells.every((c) => !c)) continue
    rows.push({ prop: wbPropOf(ind), cells, series: obs.map((o) => seriesOf(ind, o)) })
  }
  return { rows, failed: codes.filter((c) => !results.get(c)), fetchedAt: new Date().toISOString() }
}
