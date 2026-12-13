import { describe, expect, it } from 'vitest'
import { classifyCategory } from '../../src/adapters/category'
import { extractBasicProperties, extractReading, selectStatements } from '../../src/adapters/wikidataProperties'
import type { RawEntity, RawStatement } from '../../src/services/wikidata/schemas'
import { formatWikiTime, julianToGregorian, parseWikiTime } from '../../src/utils/date'
import { stripHtml, safeExternalUrl } from '../../src/utils/sanitize'
import { toSearchResult } from '../../src/services/providers/explorer'
import { relationOf } from '../../src/services/providers/graph'

const GREG = 'http://www.wikidata.org/entity/Q1985727'
const JUL = 'http://www.wikidata.org/entity/Q1985786'

describe('日付（精度を保持し補完しない）', () => {
  it('日単位', () => {
    const t = parseWikiTime({ time: '+1879-03-14T00:00:00Z', precision: 11, calendarmodel: GREG })!
    expect(formatWikiTime(t)).toBe('1879年3月14日')
  })
  it('年単位なら月日を表示しない', () => {
    const t = parseWikiTime({ time: '+1543-01-01T00:00:00Z', precision: 9, calendarmodel: GREG })!
    expect(t.month).toBeUndefined()
    expect(t.day).toBeUndefined()
    expect(formatWikiTime(t)).toBe('1543年')
  })
  it('紀元前・年までのユリウス暦（年の表記は暦で変わらないので注記しない）', () => {
    const t = parseWikiTime({ time: '-0551-00-00T00:00:00Z', precision: 9, calendarmodel: JUL })!
    expect(formatWikiTime(t)).toBe('紀元前551年')
    expect(t.calendar).toBe('julian')
  })
  it('日までのユリウス暦はグレゴリオ暦（西暦）に換算し、元の値を残す', () => {
    // 徳川家康の誕生日: ユリウス暦 1543年1月31日 = グレゴリオ暦 1543年2月10日
    const t = parseWikiTime({ time: '+1543-01-31T00:00:00Z', precision: 11, calendarmodel: JUL })!
    expect(t).toMatchObject({ year: 1543, month: 2, day: 10, calendar: 'gregorian', julianOriginal: { year: 1543, month: 1, day: 31 } })
    expect(formatWikiTime(t)).toBe('1543年2月10日') // 元の暦は表記しない
  })
  it('月までのユリウス暦は換算できないので注記する', () => {
    const t = parseWikiTime({ time: '+1600-10-00T00:00:00Z', precision: 10, calendarmodel: JUL })!
    expect(formatWikiTime(t)).toBe('1600年10月（ユリウス暦）')
  })
  it('暦の換算（グレゴリオ暦の切り替え日・年をまたぐ日・紀元前）', () => {
    expect(julianToGregorian(1582, 10, 5)).toEqual({ year: 1582, month: 10, day: 15 })
    expect(julianToGregorian(1616, 6, 1)).toEqual({ year: 1616, month: 6, day: 11 })
    expect(julianToGregorian(1600, 12, 25)).toEqual({ year: 1601, month: 1, day: 4 })
    expect(julianToGregorian(1900, 2, 29)).toEqual({ year: 1900, month: 3, day: 13 }) // ユリウス暦にだけある日
    expect(julianToGregorian(-44, 3, 15)).toEqual({ year: -44, month: 3, day: 13 }) // 紀元前44年3月15日
  })
  it('年代・世紀', () => {
    expect(formatWikiTime(parseWikiTime({ time: '+1980-00-00T00:00:00Z', precision: 8, calendarmodel: GREG })!)).toBe('1980年代')
    expect(formatWikiTime(parseWikiTime({ time: '+1901-00-00T00:00:00Z', precision: 7, calendarmodel: GREG })!)).toBe('20世紀')
  })
  it('不正な値は undefined', () => {
    expect(parseWikiTime({ time: 'abc', precision: 11 })).toBeUndefined()
    expect(parseWikiTime(null)).toBeUndefined()
  })
})

describe('カテゴリー判定', () => {
  it('人物（Q5）', () => {
    expect(classifyCategory([new Set(['Q5']), new Set(), new Set()])).toBe('person')
  })
  it('近い階層の一致を優先する', () => {
    // 直接の分類は映画、上位階層に組織が含まれていても映画を選ぶ
    expect(classifyCategory([new Set(['Q11424']), new Set(['Q43229']), new Set()])).toBe('film')
  })
  it('上位階層で一致', () => {
    expect(classifyCategory([new Set(['Q999999']), new Set(['Q515']), new Set()])).toBe('place')
  })
  it('例外表: 氏族（Q2575910）は上位階層で組織になっても「歴史・出来事」', () => {
    expect(classifyCategory([new Set(['Q2575910']), new Set(['Q43229']), new Set()])).toBe('history')
  })
  it('乗り物・製品のモデル（自動車モデルのシリーズ → 乗り物モデルのシリーズ）は「科学・技術」', () => {
    expect(classifyCategory([new Set(['Q59773381']), new Set(['Q29048319']), new Set()])).toBe('science')
  })
  it('ロケットの種類は「宇宙・天文」（上位の車両ファミリーより近い階層を優先）', () => {
    expect(classifyCategory([new Set(['Q109542585']), new Set(['Q22999537']), new Set()])).toBe('space')
  })
  it('料理は「その他」に確定し、上位の「商品」などで別カテゴリーにしない', () => {
    expect(classifyCategory([new Set(['Q41415']), new Set(['Q746549']), new Set(['Q2424752'])])).toBe('other')
  })
  it('中央銀行は株式会社でもあるが「政治・経済」（例外表）', () => {
    expect(classifyCategory([new Set(['Q891723', 'Q66344']), new Set(), new Set()])).toBe('politics')
  })
  it('関係の種類（リンクの向き）', () => {
    expect(relationOf(true, true)).toBe('mutual-link')
    expect(relationOf(true, false)).toBe('link')
    expect(relationOf(false, true)).toBe('backlink')
    expect(relationOf(false, false)).toBe('similar')
  })
  it('一致しなければ「その他」（推測しない）', () => {
    expect(classifyCategory([new Set(['Q999999']), new Set(), new Set()])).toBe('other')
    expect(classifyCategory(undefined)).toBe('other')
  })
})

const st = (value: unknown, type: string, rank: RawStatement['rank'] = 'normal', datatype?: string, qualifiers?: RawStatement['qualifiers']): RawStatement => ({
  mainsnak: { snaktype: 'value', property: 'P', datatype, datavalue: { type, value } },
  rank,
  qualifiers,
})
const pop = (amount: string, year: number, rank: RawStatement['rank'] = 'normal') =>
  st({ amount, unit: '1' }, 'quantity', rank, 'quantity', {
    P585: [{ snaktype: 'value', property: 'P585', datavalue: { type: 'time', value: { time: `+${year}-01-01T00:00:00Z`, precision: 9, calendarmodel: GREG } } }],
  })

describe('Wikidata の文の選択', () => {
  it('推奨ランクがあればそれだけを使い、非推奨は使わない', () => {
    const s = selectStatements([st({ id: 'Q1' }, 'wikibase-entityid', 'normal'), st({ id: 'Q2' }, 'wikibase-entityid', 'preferred'), st({ id: 'Q3' }, 'wikibase-entityid', 'deprecated')], 'P27')
    expect(s).toHaveLength(1)
    expect((s[0].mainsnak.datavalue!.value as { id: string }).id).toBe('Q2')
  })
  it('人口は最新時点の 1 件だけ', () => {
    const s = selectStatements([pop('100', 2000), pop('300', 2020), pop('200', 2010)], 'P1082')
    expect(s).toHaveLength(1)
    expect((s[0].mainsnak.datavalue!.value as { amount: string }).amount).toBe('300')
  })
})

describe('基本情報の抽出', () => {
  const entity: RawEntity = {
    id: 'Q1',
    claims: {
      P31: [st({ id: 'Q5' }, 'wikibase-entityid')],
      P569: [st({ time: '+1534-06-23T00:00:00Z', precision: 11, calendarmodel: JUL }, 'time')],
      P1814: [st('おだのぶなが', 'string', 'normal', 'string')],
      P856: [st('https://example.org/', 'string', 'normal', 'url')],
      P2046: [st({ amount: '+377975', unit: 'http://www.wikidata.org/entity/Q712226' }, 'quantity')],
    },
  }
  it('値と参照 QID を取り出す', () => {
    const r = extractBasicProperties(entity)
    expect(r.properties.map((p) => p.pid)).toEqual(['P31', 'P569', 'P2046', 'P856'])
    expect(r.referencedQids.sort()).toEqual(['Q5', 'Q712226'])
    expect(extractReading(entity)).toBe('おだのぶなが')
  })
  it('値のない文（somevalue/novalue）は表示しない', () => {
    const r = extractBasicProperties({ id: 'Q2', claims: { P569: [{ mainsnak: { snaktype: 'somevalue', property: 'P569' }, rank: 'normal' }] } })
    expect(r.properties).toHaveLength(0)
  })
})

describe('サニタイズ', () => {
  it('HTML タグを除去し、スクリプトは実行しない', () => {
    expect(stripHtml('<a href="//x">Taro</a> <script>alert(1)</script><b>Yamada</b>')).toBe('Taro alert(1)Yamada')
    expect(stripHtml('<img src=x onerror=alert(1)>')).toBeUndefined()
  })
  it('http/https 以外の URL を拒否', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBeUndefined()
    expect(safeExternalUrl('//upload.wikimedia.org/a.jpg')).toBe('https://upload.wikimedia.org/a.jpg')
  })
})

describe('検索結果への変換', () => {
  it('QID を共通識別子にし、曖昧さ回避を判定する', () => {
    const r = toSearchResult({ title: '富士', pageprops: { wikibase_item: 'Q1', disambiguation: '' }, pageimage: 'Mt_Fuji.jpg' }, 'ja')
    expect(r.id).toBe('Q1')
    expect(r.isDisambiguation).toBe(true)
    expect(r.pageImage).toBe('Mt Fuji.jpg')
  })
  it('QID がなければ 情報源:タイトル', () => {
    expect(toSearchResult({ title: 'X' }, 'en').id).toBe('wikipedia-en:X')
  })
})
