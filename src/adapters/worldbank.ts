import type { WikiTime } from '../types/models'
import type { CompareProp, QuantityValue, SeriesPoint, UnitGroup } from './compare'
import type { Observation } from '../services/worldbank/worldbank'

// 世界銀行の指標 → 比較の共通形式（CompareProp・QuantityValue）。
// 値のない国・年は未取得のまま（0 にしない）。単位はウィキデータの比較と同じ表記にそろえる。

export interface WorldBankIndicator {
  id: string
  label: string
  definition: string
  unitGroup: UnitGroup
  /** 単位の QID（ウィキデータの比較と同じ単位のキーにするため） */
  unitQid: string
  unitLabel?: string
  countUnit?: string
  additive?: boolean
}

export const WB_INDICATORS: WorldBankIndicator[] = [
  { id: 'SP.POP.TOTL', label: '人口', definition: '総人口（世界銀行 SP.POP.TOTL）。年ごとの推計値', unitGroup: 'number', unitQid: '', countUnit: '人', additive: true },
  { id: 'NY.GDP.MKTP.CD', label: '名目GDP', definition: '国内総生産、名目・アメリカ合衆国ドル建て（世界銀行 NY.GDP.MKTP.CD）', unitGroup: 'currency', unitQid: 'Q4917', unitLabel: 'アメリカ合衆国ドル', additive: true },
  { id: 'NY.GDP.PCAP.CD', label: '1人あたり名目GDP', definition: '1人あたり国内総生産、名目・アメリカ合衆国ドル建て（世界銀行 NY.GDP.PCAP.CD）', unitGroup: 'currency', unitQid: 'Q4917', unitLabel: 'アメリカ合衆国ドル' },
  { id: 'AG.SRF.TOTL.K2', label: '面積', definition: '国土面積（内水面を含む。世界銀行 AG.SRF.TOTL.K2）', unitGroup: 'area', unitQid: 'Q712226', additive: true },
  { id: 'SP.DYN.LE00.IN', label: '平均寿命', definition: '出生時の平均余命（世界銀行 SP.DYN.LE00.IN）', unitGroup: 'number', unitQid: '', countUnit: '年' },
]

export const wbPropOf = (ind: WorldBankIndicator): CompareProp => ({
  pid: `WB:${ind.id}`,
  label: ind.label,
  kind: 'quantity',
  definition: ind.definition,
  unitGroup: ind.unitGroup,
  additive: ind.additive,
  countUnit: ind.countUnit,
  source: 'worldbank',
})

const yearTime = (year: number): WikiTime => ({ year, precision: 9, calendar: 'gregorian' })

/** 比べるための単位のキー（ウィキデータの比較と同じ：面積 km²・通貨は QID・数 ''） */
const keyOf = (ind: WorldBankIndicator) => (ind.unitGroup === 'area' ? 'km²' : ind.unitGroup === 'currency' ? ind.unitQid : '')

/** 観測値の中で最も新しい年の値。観測値がなければ undefined（未取得） */
export function latestValue(ind: WorldBankIndicator, obs: Observation[] | undefined): QuantityValue | undefined {
  const last = obs?.length ? obs[obs.length - 1] : undefined
  if (!last) return undefined
  return {
    amount: last.value,
    unitQid: ind.unitQid,
    unitLabel: ind.unitLabel,
    pointInTime: yearTime(last.year),
    comparable: last.value,
    comparableKey: keyOf(ind),
  }
}

export function seriesOf(ind: WorldBankIndicator, obs: Observation[] | undefined): { key: string; points: SeriesPoint[] } {
  return { key: keyOf(ind), points: (obs ?? []).map((o) => ({ year: o.year, value: o.value, time: yearTime(o.year) })) }
}
