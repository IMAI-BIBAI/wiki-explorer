import type { RawEntity, RawStatement } from '../services/wikidata/schemas'
import type { WikiTime } from '../types/models'
import { parseWikiTime, wikiTimeSortKey } from '../utils/date'
import { selectStatements, snakToValue } from './wikidataProperties'

// 比較表・グラフ用に、ウィキデータの文から値を取り出す（要件 6.8・6.9）。
// - 未取得の値は undefined のままにし、0 として扱わない
// - 数値は単位と基準年（時点 P585）を保持する
// - 単位が違う数値は、決まった換算表で換算できる場合だけ比べる（為替などは推測しない）

export type CompareKind = 'entity' | 'time' | 'quantity' | 'count'
/** 換算の種類。currency は通貨ごとに別の単位として扱い、換算しない */
export type UnitGroup = 'area' | 'length' | 'number' | 'currency'

export interface CompareProp {
  pid: string
  label: string
  kind: CompareKind
  /** 項目の定義（見出しの説明に表示する） */
  definition: string
  unitGroup?: UnitGroup
  /** 足し合わせて意味のある量（円グラフで割合を示せる） */
  additive?: boolean
  /** 値の表示件数の上限（entity のとき） */
  max?: number
  /** 単位のない数の表示単位（例: 人） */
  countUnit?: string
  /** 取得元（省略時はウィキデータ） */
  source?: 'wikidata' | 'worldbank'
}

export const COMPARE_PROPS: CompareProp[] = [
  { pid: 'P31', label: '分類', kind: 'entity', max: 3, definition: 'ウィキデータの「分類（P31）」。その項目が何の一種か' },
  { pid: 'P569', label: '生年月日', kind: 'time', definition: '生まれた日（P569）' },
  { pid: 'P570', label: '没年月日', kind: 'time', definition: '亡くなった日（P570）' },
  { pid: 'P19', label: '出身地', kind: 'entity', definition: '生まれた場所（出生地 P19）' },
  { pid: 'P571', label: '設立・成立', kind: 'time', definition: '設立・創業・成立した日（P571）' },
  { pid: 'P577', label: '公開日・発売日', kind: 'time', definition: '最初に公開・発売された日（P577）。国ごとに複数ある場合はすべて表示' },
  { pid: 'P17', label: '国', kind: 'entity', max: 3, definition: '所在する国（P17）' },
  { pid: 'P131', label: '所在地', kind: 'entity', max: 3, definition: '所在する行政区画（P131）' },
  { pid: 'P159', label: '本社所在地', kind: 'entity', definition: '本社の所在地（P159）' },
  { pid: 'P1082', label: '人口', kind: 'quantity', unitGroup: 'number', additive: true, countUnit: '人', definition: 'その地域に住む人の数（P1082）。時点の異なる値がある場合は最新の値' },
  { pid: 'P2046', label: '面積', kind: 'quantity', unitGroup: 'area', additive: true, definition: '面積（P2046）。平方キロメートルに換算して比べる' },
  { pid: 'P2044', label: '標高', kind: 'quantity', unitGroup: 'length', definition: '海面からの高さ（P2044）。メートルに換算して比べる' },
  { pid: 'P2139', label: '売上高', kind: 'quantity', unitGroup: 'currency', definition: '企業の売上高（総収入 P2139）。通貨が異なる値は為替を推測できないため比べない' },
  { pid: 'P1128', label: '従業員数', kind: 'quantity', unitGroup: 'number', additive: true, countUnit: '人', definition: '従業員の数（P1128）。時点の異なる値がある場合は最新の値' },
  { pid: 'P166', label: '受賞歴', kind: 'count', definition: '受けた賞（P166）の件数と一覧' },
]

/** 単位の換算表（QID → 基準の単位あたりの倍率）。表にない単位は換算しない */
export const UNIT_TABLE: Record<Exclude<UnitGroup, 'currency'>, { base: string; units: Record<string, number> }> = {
  area: { base: 'km²', units: { Q712226: 1, Q25343: 1e-6, Q35852: 0.01, Q232291: 2.589988110336, Q81292: 0.0040468564224 } },
  length: { base: 'm', units: { Q11573: 1, Q828224: 1000, Q3710: 0.3048 } },
  // 人数などの単位のない数
  number: { base: '', units: { '': 1 } },
}

export interface QuantityValue {
  amount: number
  /** 単位の QID（単位のない数は ''） */
  unitQid: string
  unitLabel?: string
  /** 時点（P585）。未登録なら undefined（基準年不明） */
  pointInTime?: WikiTime
  /** 比べるための値（基準の単位に換算）。換算できなければ undefined */
  comparable?: number
  /** 比べるための単位のキー（換算できる単位はその種類の基準単位、通貨は通貨の QID） */
  comparableKey?: string
}

export type CompareCell =
  | { kind: 'entity'; items: Array<{ qid: string; label?: string }>; omitted: number }
  | { kind: 'time'; times: WikiTime[] }
  | { kind: 'quantity'; value: QuantityValue }
  | { kind: 'count'; count: number; items: Array<{ qid: string; label?: string }> }

const usable = (sts: RawStatement[] | undefined) => (sts ?? []).filter((s) => s.rank !== 'deprecated')

function pointInTimeOf(st: RawStatement): WikiTime | undefined {
  const q = st.qualifiers?.P585?.[0]
  return q?.snaktype === 'value' && q.datavalue?.type === 'time' ? parseWikiTime(q.datavalue.value) : undefined
}

/** 数値の文を QuantityValue にする（単位を比べられる形にそろえる） */
export function toQuantity(st: RawStatement, group: UnitGroup): QuantityValue | undefined {
  const v = snakToValue(st.mainsnak)
  if (v?.type !== 'quantity') return undefined
  const unitQid = v.unitQid ?? ''
  const base: QuantityValue = { amount: v.amount, unitQid, pointInTime: pointInTimeOf(st) }
  if (group === 'currency') return unitQid ? { ...base, comparable: v.amount, comparableKey: unitQid } : base
  const table = UNIT_TABLE[group]
  const factor = table.units[unitQid]
  return factor === undefined ? base : { ...base, comparable: v.amount * factor, comparableKey: table.base }
}

/**
 * 表示する 1 つの数値を選ぶ。推奨ランクがあればその中から、なければ通常ランクから、
 * 時点が最も新しい値を選ぶ（時点のない値しかなければ最初の値）。
 */
export function pickQuantity(statements: RawStatement[] | undefined, group: UnitGroup): QuantityValue | undefined {
  const sts = usable(statements)
  const preferred = sts.filter((s) => s.rank === 'preferred')
  const pool = (preferred.length ? preferred : sts).map((s) => toQuantity(s, group)).filter((q): q is QuantityValue => !!q)
  if (!pool.length) return undefined
  const dated = pool.filter((q) => q.pointInTime).sort((a, b) => wikiTimeSortKey(b.pointInTime!) - wikiTimeSortKey(a.pointInTime!))
  return dated[0] ?? pool[0]
}

export interface SeriesPoint { year: number; value: number; time: WikiTime }

/**
 * 時系列の推移（時点付きの値を年ごとに 1 つ）。比べられる単位に換算できる値だけを使う。
 * 同じ年に複数ある場合は推奨ランク、次に先に登録された値を使う。
 */
export function quantitySeries(statements: RawStatement[] | undefined, group: UnitGroup, key: string): SeriesPoint[] {
  const byYear = new Map<number, { p: SeriesPoint; preferred: boolean }>()
  for (const st of usable(statements)) {
    const q = toQuantity(st, group)
    if (!q?.pointInTime || q.comparable === undefined || q.comparableKey !== key) continue
    const year = q.pointInTime.year
    const preferred = st.rank === 'preferred'
    const cur = byYear.get(year)
    if (!cur || (preferred && !cur.preferred)) byYear.set(year, { p: { year, value: q.comparable, time: q.pointInTime }, preferred })
  }
  return [...byYear.values()].map((x) => x.p).sort((a, b) => a.year - b.year)
}

const QID = /^Q[1-9]\d*$/

/** 1 つの項目・1 つの比較項目の値。値がなければ undefined（未取得） */
export function extractCell(entity: RawEntity, prop: CompareProp): CompareCell | undefined {
  const sts = entity.claims?.[prop.pid]
  switch (prop.kind) {
    case 'entity': {
      const ids = selectStatements(sts, prop.pid).map((s) => snakToValue(s.mainsnak)).flatMap((v) => (v?.type === 'entity' && QID.test(v.qid) ? [v.qid] : []))
      const unique = [...new Set(ids)]
      if (!unique.length) return undefined
      const max = prop.max ?? 1
      return { kind: 'entity', items: unique.slice(0, max).map((qid) => ({ qid })), omitted: Math.max(0, unique.length - max) }
    }
    case 'time': {
      const times = selectStatements(sts, prop.pid).map((s) => snakToValue(s.mainsnak)).flatMap((v) => (v?.type === 'time' ? [v.time] : []))
      return times.length ? { kind: 'time', times: times.sort((a, b) => wikiTimeSortKey(a) - wikiTimeSortKey(b)) } : undefined
    }
    case 'quantity': {
      const value = pickQuantity(sts, prop.unitGroup ?? 'number')
      return value ? { kind: 'quantity', value } : undefined
    }
    case 'count': {
      const ids = usable(sts).map((s) => snakToValue(s.mainsnak)).flatMap((v) => (v?.type === 'entity' && QID.test(v.qid) ? [v.qid] : []))
      const unique = [...new Set(ids)]
      // 受賞歴が登録されていない場合は「0件」ではなく未取得とする
      return unique.length ? { kind: 'count', count: unique.length, items: unique.map((qid) => ({ qid })) } : undefined
    }
  }
}

/** 比べるときの単位の表示（例: km²、m、人、日本円） */
export function comparableUnit(prop: CompareProp, sample?: QuantityValue): string {
  switch (prop.unitGroup) {
    case 'area': return UNIT_TABLE.area.base
    case 'length': return UNIT_TABLE.length.base
    case 'currency': return sample?.unitLabel ?? sample?.unitQid ?? ''
    default: return prop.countUnit ?? ''
  }
}

/** 画面に出す項目名（ウィキデータ以外の情報源の項目は取得元を付ける。例：人口（世界銀行）） */
export const propLabel = (prop: CompareProp): string => (prop.source === 'worldbank' ? `${prop.label}（世界銀行）` : prop.label)

/** 基準の単位そのものの QID（これ以外の単位の値は換算して表示する） */
const BASE_UNIT_QID: Partial<Record<UnitGroup, string>> = { area: 'Q712226', length: 'Q11573' }

export interface UnifiedQuantity {
  amount: number
  unit: string
  /** 登録された単位から換算した（元の値も併記する） */
  converted: boolean
}

/**
 * 表に表示する数値。グラフ・ランキングと同じ単位の表記にそろえる
 * （面積は km²、標高は m、通貨はウィキデータの通貨名、人数は「人」）。
 * 換算表にない単位は換算せず、登録された単位のまま表示する。
 */
export function unifiedQuantity(prop: CompareProp, v: QuantityValue): UnifiedQuantity {
  const group = prop.unitGroup ?? 'number'
  if ((group === 'area' || group === 'length') && v.comparable !== undefined) {
    return { amount: v.comparable, unit: UNIT_TABLE[group].base, converted: v.unitQid !== BASE_UNIT_QID[group] }
  }
  if (!v.unitQid) return { amount: v.amount, unit: prop.countUnit ?? '', converted: false }
  return { amount: v.amount, unit: v.unitLabel ?? v.unitQid, converted: false }
}

export interface Comparability {
  ok: boolean
  /** 比べられる場合の単位のキー */
  key?: string
  /** 比べられない理由 */
  reason?: string
  /** 値のある項目の基準年が異なる */
  mixedYears: boolean
}

/**
 * 数値の比較項目について、選んだ対象どうしを比べられるか判定する。
 * 値のある対象が 2 件以上あり、すべて同じ単位（換算後）のときだけ比べられる。
 */
export function comparability(values: Array<QuantityValue | undefined>): Comparability {
  const present = values.filter((v): v is QuantityValue => !!v)
  const years = new Set(present.map((v) => (v.pointInTime ? v.pointInTime.year : 'unknown')))
  const mixedYears = years.size > 1
  if (present.length < 2) return { ok: false, reason: '値が登録されている対象が2件未満です', mixedYears }
  if (present.some((v) => v.comparable === undefined)) return { ok: false, reason: '換算できない単位の値が含まれています', mixedYears }
  const keys = new Set(present.map((v) => v.comparableKey))
  if (keys.size > 1) return { ok: false, reason: '単位（通貨）が異なるため比べられません。為替などの換算は推測になるため行いません', mixedYears }
  return { ok: true, key: [...keys][0], mixedYears }
}
