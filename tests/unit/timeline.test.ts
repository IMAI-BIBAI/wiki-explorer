import { describe, expect, it } from 'vitest'
import { eventSpan, extractTimeline, participationEvent, workEvent } from '../../src/adapters/timeline'
import type { RawEntity, RawStatement } from '../../src/services/wikidata/schemas'
import { astroYear, formatAxisYear, inputYearToAstro, ticks, tickStep, timeSpan } from '../../src/utils/timeScale'

const GREG = 'http://www.wikidata.org/entity/Q1985727'
const JUL = 'http://www.wikidata.org/entity/Q1985786'
const time = (t: string, precision: number, cal = GREG) => ({ snaktype: 'value', property: 'P', datavalue: { type: 'time', value: { time: t, precision, calendarmodel: cal } } })
const item = (id: string) => ({ snaktype: 'value', property: 'P', datavalue: { type: 'wikibase-entityid', value: { id } } })
const st = (mainsnak: object, extra: Partial<RawStatement> = {}): RawStatement => ({ id: `S${Math.random()}`, rank: 'normal', mainsnak, ...extra } as RawStatement)

describe('timeSpan（精度を保った横軸の範囲）', () => {
  it('日・月・年の精度', () => {
    const d = timeSpan({ year: 1543, month: 1, day: 31, precision: 11, calendar: 'gregorian' })
    expect(d[0]).toBeGreaterThan(1543)
    expect(d[1]).toBeLessThanOrEqual(1543 + 1 / 12 + 1e-9) // 1月の中に収まる
    expect(timeSpan({ year: 1600, month: 10, precision: 10, calendar: 'gregorian' })).toEqual([1600 + 9 / 12, 1600 + 10 / 12])
    // 年までしか分からない場合は月日を補わず、その1年全体
    expect(timeSpan({ year: 1600, precision: 9, calendar: 'gregorian' })).toEqual([1600, 1601])
  })

  it('年代・世紀・千年紀は幅を持つ（formatWikiTime と同じ区切り）', () => {
    expect(timeSpan({ year: 1870, precision: 8, calendar: 'gregorian' })).toEqual([1870, 1880])
    expect(timeSpan({ year: 1801, precision: 7, calendar: 'gregorian' })).toEqual([1801, 1901]) // 19世紀
    expect(timeSpan({ year: 1900, precision: 7, calendar: 'gregorian' })).toEqual([1801, 1901]) // 19世紀
    expect(timeSpan({ year: 2000, precision: 6, calendar: 'gregorian' })).toEqual([1001, 2001]) // 2千年紀
  })

  it('紀元前（ウィキデータの -551 = 紀元前551年 = 天文学的年 -550）', () => {
    expect(astroYear(-551)).toBe(-550)
    expect(timeSpan({ year: -551, precision: 9, calendar: 'julian' })).toEqual([-550, -549])
    // 紀元前5世紀 = 紀元前500年〜紀元前401年 → 天文学的年 -499 〜 -400
    expect(timeSpan({ year: -500, precision: 7, calendar: 'gregorian' })).toEqual([-499, -399])
    // 紀元前1年と紀元1年は隣り合う
    expect(timeSpan({ year: -1, precision: 9, calendar: 'gregorian' })[1]).toBe(timeSpan({ year: 1, precision: 9, calendar: 'gregorian' })[0])
  })

  it('千年紀より粗い精度は幅を持たない点', () => {
    const [a, b] = timeSpan({ year: -10000, precision: 4, calendar: 'gregorian' })
    expect(a).toBe(b)
  })
})

describe('目盛り', () => {
  it('表示用の年（0年は存在しない）', () => {
    expect(formatAxisYear(0)).toBe('紀元前1年')
    expect(formatAxisYear(-99)).toBe('紀元前100年')
    expect(formatAxisYear(1600)).toBe('1600年')
    expect(inputYearToAstro(-500)).toBe(-499)
  })

  it('紀元前・紀元後とも区切りのよい年に置く', () => {
    const t = ticks(-250, 250, 100)
    expect(t.map(formatAxisYear)).toEqual(['紀元前200年', '紀元前100年', '100年', '200年'])
  })

  it('間隔は拡大率に応じて選ぶ', () => {
    expect(tickStep(100)).toBe(1)
    expect(tickStep(1)).toBe(100)
  })
})

describe('extractTimeline', () => {
  const entity: RawEntity = {
    id: 'Q1',
    claims: {
      P569: [st(time('+1543-01-31T00:00:00Z', 11, JUL))],
      P570: [st(time('+1616-00-00T00:00:00Z', 9))],
      P39: [
        st(item('Q100'), { qualifiers: { P580: [time('+1603-00-00T00:00:00Z', 9)], P582: [time('+1605-00-00T00:00:00Z', 9)] } } as Partial<RawStatement>),
        st(item('Q101'), { qualifiers: { P580: [time('+1590-00-00T00:00:00Z', 9)] } } as Partial<RawStatement>),
        st(item('Q102')),
        st(item('Q103'), { rank: 'deprecated', qualifiers: { P585: [time('+1600-00-00T00:00:00Z', 9)] } } as Partial<RawStatement>),
      ],
      P166: [st(item('Q200'), { qualifiers: { P585: [time('+1600-00-00T00:00:00Z', 9)] } } as Partial<RawStatement>)],
      P800: [st(item('Q300')), st(item('Q300'))],
    },
  }
  const r = extractTimeline(entity)

  it('自身の日付と、期間・時点のある関係を取り出し、日付順に並べる', () => {
    expect(r.events.map((e) => e.label)).toEqual(['誕生', '役職', '受賞', '役職', '死去'])
    const birth = r.events[0]
    // ユリウス暦の日付はグレゴリオ暦に換算して置く
    expect(birth.start).toMatchObject({ year: 1543, month: 2, day: 10, calendar: 'gregorian', julianOriginal: { year: 1543, month: 1, day: 31 } })
    const death = r.events.find((e) => e.label === '死去')!
    expect(death.start.month).toBeUndefined() // 年精度の値に月日を補わない
  })

  it('期間の両端・片方だけを区別し、終わりのない期間を推測しない', () => {
    const full = r.events.find((e) => e.other?.qid === 'Q100')!
    expect(full.end?.year).toBe(1605)
    expect(full.partial).toBeUndefined()
    const startOnly = r.events.find((e) => e.other?.qid === 'Q101')!
    expect(startOnly.partial).toBe('start-only')
    expect(startOnly.end).toBeUndefined()
    expect(eventSpan(startOnly)).toEqual([1590, 1591])
  })

  it('日付のない関係は年表に置かず、非推奨ランクは使わない', () => {
    expect(r.undated.map((u) => u.other?.qid)).toEqual(['Q102'])
    expect(r.events.some((e) => e.other?.qid === 'Q103')).toBe(false)
    expect(r.otherQids).toEqual(expect.arrayContaining(['Q100', 'Q101', 'Q102', 'Q200']))
    expect(r.workQids).toEqual(['Q300'])
  })

  it('参加した戦争・出来事: 文に日付があればそれを使い、なければ相手の項目から読む', () => {
    const e: RawEntity = {
      id: 'Q1',
      claims: {
        P607: [
          st(item('Q500'), { qualifiers: { P585: [time('+1600-10-21T00:00:00Z', 11)] } } as Partial<RawStatement>),
          st(item('Q501'), { id: 'Q1$p' }),
          st(item('Q501')), // 重複
        ],
        P1344: [st(item('Q502'), { rank: 'deprecated' })],
      },
    }
    const r = extractTimeline(e)
    expect(r.events.find((x) => x.other?.qid === 'Q500')?.label).toBe('参加した戦い・出来事')
    expect(r.participations).toEqual([{ qid: 'Q501', via: { pid: 'P607', subject: 'Q1', statementId: 'Q1$p' } }])
  })

  it('相手の項目の日付: 時点、なければ開始〜終了。日付がなければ作らない', () => {
    const via = { pid: 'P710', subject: 'Q600', statementId: 'Q600$x' }
    const battle: RawEntity = { id: 'Q600', claims: { P585: [st(time('+1573-01-25T00:00:00Z', 11, JUL), { id: 'Q600$d' })] } }
    const ev = participationEvent(battle, via)!
    expect(ev).toMatchObject({ pid: 'P585', subject: 'Q600', statementId: 'Q600$d', via, kind: 'event' })
    expect(ev.start).toMatchObject({ year: 1573, month: 2, day: 4, calendar: 'gregorian' })

    const war: RawEntity = { id: 'Q601', claims: { P580: [st(time('+1467-00-00T00:00:00Z', 9))], P582: [st(time('+1477-00-00T00:00:00Z', 9))] } }
    const w = participationEvent(war, via)!
    expect([w.start.year, w.end?.year, w.pid]).toEqual([1467, 1477, 'P580'])

    expect(participationEvent({ id: 'Q602', claims: {} }, via)).toBeUndefined()
  })

  it('作品は公開日（複数あれば最も早いもの）、なければ成立日', () => {
    const work: RawEntity = { id: 'Q300', claims: { P577: [st(time('+1999-05-01T00:00:00Z', 11)), st(time('+1998-12-01T00:00:00Z', 10))] } }
    expect(workEvent(work)?.start).toMatchObject({ year: 1998, month: 12 })
    const work2: RawEntity = { id: 'Q301', claims: { P571: [st(time('+1814-00-00T00:00:00Z', 9))] } }
    expect(workEvent(work2)?.pid).toBe('P571')
    expect(workEvent({ id: 'Q302', claims: {} })).toBeUndefined()
  })
})
