import { describe, expect, it } from 'vitest'
import { COMPARE_PROPS, comparability, comparableUnit, extractCell, pickQuantity, quantitySeries, unifiedQuantity, type QuantityValue } from '../../src/adapters/compare'
import { buildRankingQuery, RANKING_TEMPLATES } from '../../src/config/rankingTemplates'
import type { RawEntity, RawStatement } from '../../src/services/wikidata/schemas'

const GREG = 'http://www.wikidata.org/entity/Q1985727'
const U = (q: string) => `http://www.wikidata.org/entity/${q}`
const qty = (amount: string, unit = '1') => ({ snaktype: 'value', property: 'P', datavalue: { type: 'quantity', value: { amount, unit: unit === '1' ? '1' : U(unit) } } })
const year = (y: number) => ({ snaktype: 'value', property: 'P585', datavalue: { type: 'time', value: { time: `+${y}-00-00T00:00:00Z`, precision: 9, calendarmodel: GREG } } })
const st = (mainsnak: object, opts: { rank?: RawStatement['rank']; y?: number } = {}): RawStatement =>
  ({ rank: opts.rank ?? 'normal', mainsnak, qualifiers: opts.y ? { P585: [year(opts.y)] } : undefined } as RawStatement)
const prop = (pid: string) => COMPARE_PROPS.find((p) => p.pid === pid)!

describe('数値の選び方', () => {
  it('推奨ランクの中で時点が最も新しい値', () => {
    const v = pickQuantity([st(qty('+100'), { y: 2020 }), st(qty('+90'), { rank: 'preferred', y: 2010 }), st(qty('+95'), { rank: 'preferred', y: 2015 })], 'number')
    expect(v?.amount).toBe(95)
    expect(v?.pointInTime?.year).toBe(2015)
  })

  it('非推奨は使わない。値がなければ undefined（0 にしない）', () => {
    expect(pickQuantity([st(qty('+5'), { rank: 'deprecated' })], 'number')).toBeUndefined()
    expect(pickQuantity(undefined, 'number')).toBeUndefined()
  })

  it('面積は換算表で km² にそろえる。表にない単位は換算しない', () => {
    expect(pickQuantity([st(qty('+2500000', 'Q25343'))], 'area')).toMatchObject({ comparable: 2.5, comparableKey: 'km²' }) // m²
    expect(pickQuantity([st(qty('+10', 'Q232291'))], 'area')?.comparable).toBeCloseTo(25.8998811, 5) // 平方マイル
    const unknown = pickQuantity([st(qty('+10', 'Q999999'))], 'area')
    expect(unknown?.comparable).toBeUndefined()
  })

  it('通貨は通貨ごとに別の単位として扱う（換算しない）', () => {
    expect(pickQuantity([st(qty('+1000', 'Q8146'))], 'currency')).toMatchObject({ comparable: 1000, comparableKey: 'Q8146' })
  })
})

describe('比べられるかの判定', () => {
  const v = (comparable: number | undefined, key: string | undefined, y?: number): QuantityValue =>
    ({ amount: comparable ?? 0, unitQid: '', comparable, comparableKey: key, pointInTime: y ? { year: y, precision: 9, calendar: 'gregorian' } : undefined })

  it('同じ単位なら比べられる。未取得の対象は判定から除く', () => {
    expect(comparability([v(1, 'km²', 2020), undefined, v(2, 'km²', 2020)])).toEqual({ ok: true, key: 'km²', mixedYears: false })
  })
  it('通貨が違う・換算できない・値が 1 件だけなら比べない', () => {
    expect(comparability([v(1, 'Q8146'), v(2, 'Q4917')]).ok).toBe(false)
    expect(comparability([v(1, 'km²'), v(undefined, undefined)]).ok).toBe(false)
    expect(comparability([v(1, 'km²'), undefined]).reason).toContain('2件未満')
  })
  it('基準年が異なることを知らせる', () => {
    expect(comparability([v(1, '', 2020), v(2, '', 2015)]).mixedYears).toBe(true)
  })
  it('表示する単位', () => {
    expect(comparableUnit(prop('P2046'))).toBe('km²')
    expect(comparableUnit(prop('P1082'))).toBe('人')
    expect(comparableUnit(prop('P2139'), { amount: 1, unitQid: 'Q8146', unitLabel: '日本円' })).toBe('日本円')
  })
})

describe('表の数値の表記（グラフと同じ単位にそろえる）', () => {
  it('面積は km² に換算して表示し、元の単位が違えば換算したことを示す', () => {
    const m2 = pickQuantity([st(qty('+2500000', 'Q25343'))], 'area')!
    expect(unifiedQuantity(prop('P2046'), { ...m2, unitLabel: '平方メートル' })).toEqual({ amount: 2.5, unit: 'km²', converted: true })
    const km2 = pickQuantity([st(qty('+377973.68', 'Q712226'))], 'area')!
    expect(unifiedQuantity(prop('P2046'), { ...km2, unitLabel: '平方キロメートル' })).toEqual({ amount: 377973.68, unit: 'km²', converted: false })
  })
  it('換算表にない単位は換算せず登録された単位のまま', () => {
    const v = pickQuantity([st(qty('+10', 'Q999999'))], 'area')!
    expect(unifiedQuantity(prop('P2046'), { ...v, unitLabel: '謎の単位' })).toEqual({ amount: 10, unit: '謎の単位', converted: false })
  })
  it('通貨はウィキデータの通貨名、人数は「人」', () => {
    const usd = pickQuantity([st(qty('+1000', 'Q4917'))], 'currency')!
    expect(unifiedQuantity(prop('P2139'), { ...usd, unitLabel: 'アメリカ合衆国ドル' }).unit).toBe('アメリカ合衆国ドル')
    expect(unifiedQuantity(prop('P1082'), pickQuantity([st(qty('+5'))], 'number')!).unit).toBe('人')
  })
})

describe('時系列と表の値', () => {
  it('年ごとに 1 つ（推奨ランク優先）、時点のない値・単位の違う値は使わない', () => {
    const s = quantitySeries([
      st(qty('+100'), { y: 2000 }), st(qty('+110'), { y: 2010 }), st(qty('+111'), { rank: 'preferred', y: 2010 }),
      st(qty('+120')), st(qty('+5', 'Q11573'), { y: 2005 }),
    ], 'number', '')
    expect(s.map((p) => [p.year, p.value])).toEqual([[2000, 100], [2010, 111]])
  })

  it('受賞歴が登録されていなければ「0件」ではなく未取得', () => {
    const e: RawEntity = { id: 'Q1', claims: {} }
    expect(extractCell(e, prop('P166'))).toBeUndefined()
    const e2: RawEntity = { id: 'Q1', claims: { P166: [st({ snaktype: 'value', property: 'P166', datavalue: { type: 'wikibase-entityid', value: { id: 'Q7191' } } })] } }
    expect(extractCell(e2, prop('P166'))).toMatchObject({ kind: 'count', count: 1 })
  })
})

describe('ランキングのテンプレート', () => {
  it('固定の値だけで SPARQL を組み立てる（最も推奨される値・時点・単位の限定）', () => {
    const gdp = buildRankingQuery(RANKING_TEMPLATES.find((t) => t.id === 'country-gdp')!)
    expect(gdp).toContain('wikibase:BestRank')
    expect(gdp).toContain('FILTER(?unit = wd:Q4917)')
    const area = buildRankingQuery(RANKING_TEMPLATES.find((t) => t.id === 'country-area')!)
    expect(area).toContain('quantityNormalized')
  })
})
