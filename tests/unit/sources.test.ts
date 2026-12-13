import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractExternalIds, isOpenLibraryId, openLibraryKind } from '../../src/adapters/externalIds'
import { openAlexRecord, openLibraryRecord } from '../../src/adapters/sourceRecords'
import { latestValue, seriesOf, WB_INDICATORS, wbPropOf } from '../../src/adapters/worldbank'
import { propLabel, unifiedQuantity } from '../../src/adapters/compare'
import { fetchCountryIndicators, isIso3 } from '../../src/services/worldbank/worldbank'
import { openLibraryIdQuery } from '../../src/services/openlibrary/openlibrary'
import type { RawEntity, RawStatement } from '../../src/services/wikidata/schemas'

const str = (pid: string, value: string, rank: RawStatement['rank'] = 'normal'): RawStatement =>
  ({ rank, mainsnak: { snaktype: 'value', property: pid, datavalue: { type: 'string', value } } } as RawStatement)
const ind = (id: string) => WB_INDICATORS.find((i) => i.id === id)!

describe('ウィキデータの外部識別子', () => {
  it('国コード（P298）と Open Library ID（P648）を形式を確かめて取り出す', () => {
    const e: RawEntity = { id: 'Q17', claims: { P298: [str('P298', 'JPN')], P648: [str('P648', 'OL1A'), str('P648', 'OL2W'), str('P648', 'bad'), str('P648', 'OL1A')] } }
    expect(extractExternalIds(e)).toEqual({ iso3: 'JPN', openLibrary: ['OL1A', 'OL2W'] })
  })
  it('推奨ランクを優先し、非推奨と形式の違う値は使わない', () => {
    const e: RawEntity = { id: 'Q1', claims: { P298: [str('P298', 'XXA', 'deprecated'), str('P298', 'jpn'), str('P298', 'DEU', 'preferred')] } }
    expect(extractExternalIds(e).iso3).toBe('DEU')
    expect(extractExternalIds({ id: 'Q2', claims: { P298: [str('P298', 'jpn')] } }).iso3).toBeUndefined()
    expect(extractExternalIds({ id: 'Q3' })).toEqual({ iso3: undefined, openLibrary: [] })
  })
  it('Open Library ID の種類', () => {
    expect(openLibraryKind('OL161167A')).toBe('author')
    expect(openLibraryKind('OL262496W')).toBe('work')
    expect(openLibraryKind('OL7353617M')).toBe('edition')
    expect(isOpenLibraryId('OL0A')).toBe(false)
    expect(isOpenLibraryId('OL1X')).toBe(false)
    expect(isIso3('JP')).toBe(false)
  })
})

describe('Open Library ID での検索条件', () => {
  it('著者・作品・版の ID をまとめ、形式の違う ID は使わない。最大5件', () => {
    expect(openLibraryIdQuery(['OL2623297A', 'OL161167A', 'OL1W', 'OL2M', 'bad'])).toBe('author_key:OL2623297A OR author_key:OL161167A OR key:/works/OL1W OR edition_key:OL2M')
    expect(openLibraryIdQuery(['OL1A', 'OL2A', 'OL3A', 'OL4A', 'OL5A', 'OL6A']).split(' OR ')).toHaveLength(5)
    expect(openLibraryIdQuery(['x'])).toBe('')
  })
})

describe('情報源ごとの検索結果を共通形式にする', () => {
  it('Open Library：作品の ID・著者・初版年・版の数（ないものは出さない）', () => {
    const r = openLibraryRecord({ key: '/works/OL262496W', title: 'A Study in Scarlet', author_name: ['Arthur Conan Doyle'], first_publish_year: 1887, edition_count: 1448 })
    expect(r).toMatchObject({ source: 'openlibrary', id: 'OL262496W', key: 'openlibrary:OL262496W', url: 'https://openlibrary.org/works/OL262496W' })
    expect(r?.meta).toEqual(['著者：Arthur Conan Doyle', '初版：1887年', '版の数：1,448'])
    expect(openLibraryRecord({ key: '/works/OL1W', title: '題名のみ' })?.meta).toEqual([])
    expect(openLibraryRecord({ key: '/books/OL1M', title: 'x' })).toBeUndefined()
    expect(openLibraryRecord({ key: '/works/OL1W' })).toBeUndefined()
  })
  it('OpenAlex：題名のタグを除き、被引用数 0 は表示・未登録は表示しない。DOI は http(s) だけ', () => {
    const r = openAlexRecord({ id: 'https://openalex.org/W123', display_name: 'On <i>Tokugawa</i>', publication_year: 2014, cited_by_count: 0, type: 'book-chapter', doi: 'https://doi.org/10.1/x', authorships: [{ author: { display_name: 'A' } }], primary_location: { source: { display_name: 'Routledge' } } })
    expect(r).toMatchObject({ id: 'W123', title: 'On Tokugawa', url: 'https://doi.org/10.1/x' })
    expect(r?.meta).toEqual(['著者：A', '2014年', 'Routledge', '書籍の章', '被引用数：0'])
    const r2 = openAlexRecord({ id: 'https://openalex.org/W9', display_name: 'T', cited_by_count: null, doi: 'javascript:alert(1)' })
    expect(r2?.meta).toEqual([])
    expect(r2?.url).toBe('https://openalex.org/W9')
    expect(openAlexRecord({ id: 'https://example.com/W1', display_name: 'T' })).toBeUndefined()
  })
})

describe('世界銀行の指標', () => {
  it('最新の年の値を、ウィキデータの比較と同じ単位のキー・表記にする', () => {
    const gdp = latestValue(ind('NY.GDP.MKTP.CD'), [{ year: 2023, value: 1 }, { year: 2024, value: 2 }])
    expect(gdp).toMatchObject({ amount: 2, comparable: 2, comparableKey: 'Q4917', pointInTime: { year: 2024, precision: 9 } })
    expect(unifiedQuantity(wbPropOf(ind('NY.GDP.MKTP.CD')), gdp!)).toEqual({ amount: 2, unit: 'アメリカ合衆国ドル', converted: false })
    const area = latestValue(ind('AG.SRF.TOTL.K2'), [{ year: 2022, value: 377970 }])
    expect(unifiedQuantity(wbPropOf(ind('AG.SRF.TOTL.K2')), area!)).toEqual({ amount: 377970, unit: 'km²', converted: false })
    expect(unifiedQuantity(wbPropOf(ind('SP.POP.TOTL')), latestValue(ind('SP.POP.TOTL'), [{ year: 2024, value: 5 }])!).unit).toBe('人')
  })
  it('観測値がなければ未取得（0 にしない）', () => {
    expect(latestValue(ind('SP.POP.TOTL'), undefined)).toBeUndefined()
    expect(latestValue(ind('SP.POP.TOTL'), [])).toBeUndefined()
    expect(seriesOf(ind('SP.POP.TOTL'), undefined).points).toEqual([])
  })
  it('項目名に取得元を付ける', () => {
    expect(propLabel(wbPropOf(ind('SP.POP.TOTL')))).toBe('人口（世界銀行）')
  })
})

describe('世界銀行 API の応答の解釈', () => {
  afterEach(() => vi.unstubAllGlobals())
  const res = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

  const obs = (indicator: string, countryiso3code: string, date: string, value: number | null) => ({ indicator: { id: indicator }, countryiso3code, date, value })

  it('1 か国の全指標を 1 回で取得。値が null の年は含めず古い順。要求していない国・指標は使わない', async () => {
    const f = vi.fn(async () => res([{ page: 1, pages: 1, lastupdated: '2026-11-11' }, [
      obs('SP.POP.TOTL', 'JPN', '2025', null),
      obs('SP.POP.TOTL', 'JPN', '2024', 2),
      obs('SP.POP.TOTL', 'JPN', '2023', 1),
      obs('NY.GDP.MKTP.CD', 'JPN', '2024', 5),
      obs('SP.POP.TOTL', 'XXX', '2024', 9),
      obs('OTHER.IND', 'JPN', '2024', 9),
    ]]))
    vi.stubGlobal('fetch', f)
    const d = await fetchCountryIndicators('JPN', ['SP.POP.TOTL', 'NY.GDP.MKTP.CD'])
    expect(d.byIndicator.get('SP.POP.TOTL')).toEqual([{ year: 2023, value: 1 }, { year: 2024, value: 2 }])
    expect(d.byIndicator.get('NY.GDP.MKTP.CD')).toEqual([{ year: 2024, value: 5 }])
    expect(d.byIndicator.has('OTHER.IND')).toBe(false)
    expect(d.lastUpdated).toBe('2026-11-11')
    expect(String((f.mock.calls[0] as unknown as [string])[0])).toContain('/country/JPN/indicator/SP.POP.TOTL;NY.GDP.MKTP.CD?source=2')
  })
  it('世界銀行にない国は空（未取得）。その他のエラーは例外。形式の違う国コード・指標では通信しない', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res([{ page: 0, pages: 0, lastupdated: null }, null])))
    expect((await fetchCountryIndicators('TWN', ['SP.POP.TOTL'])).byIndicator.size).toBe(0)
    vi.stubGlobal('fetch', vi.fn(async () => res([{ message: [{ id: '120', value: 'The provided parameter value is not valid' }] }])))
    expect((await fetchCountryIndicators('ZZZ', ['SP.POP.TOTL'])).byIndicator.size).toBe(0)
    vi.stubGlobal('fetch', vi.fn(async () => res([{ message: [{ id: '175', value: 'Invalid format' }] }])))
    await expect(fetchCountryIndicators('JPN', ['SP.POP.TOTL'])).rejects.toMatchObject({ kind: 'http' })
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect((await fetchCountryIndicators('jp', ['SP.POP.TOTL'])).byIndicator.size).toBe(0)
    expect((await fetchCountryIndicators('JPN', ['bad indicator'])).byIndicator.size).toBe(0)
    expect(f).not.toHaveBeenCalled()
  })
})
