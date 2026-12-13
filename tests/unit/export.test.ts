import { describe, expect, it } from 'vitest'
import { compareTable, queryResultsTable, rankingTable, searchResultsTable } from '../../src/features/export/csvTables'
import { wrapText } from '../../src/features/export/png'
import type { CompareProp } from '../../src/adapters/compare'
import type { QueryTemplate } from '../../src/config/queryTemplates'
import type { RankingTemplate } from '../../src/config/rankingTemplates'
import { buildBackup, mergeFavorites, parseBackup, BACKUP_SCHEMA_VERSION } from '../../src/storage/backup'
import { DEFAULT_SETTINGS } from '../../src/storage/localStore'
import { hasPartialFailure, shouldPersistQuery, trimQueries } from '../../src/storage/queryPersistPolicy'
import type { Favorite, SearchResult } from '../../src/types/models'
import { csvCell, toCsv } from '../../src/utils/csv'

describe('CSV', () => {
  it('数式として解釈される値の先頭に \' を付ける', () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('+81')).toBe("'+81")
    expect(csvCell('-cmd')).toBe("'-cmd")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('\tx')).toBe("'\tx")
    // 改行で始まる値は ' を付けたうえで引用符で囲む
    expect(csvCell('\r=x')).toBe('"\'\r=x"')
  })
  it('数値はそのまま（負の数も数値として残す）', () => {
    expect(csvCell(-5)).toBe('-5')
    expect(csvCell(0)).toBe('0')
  })
  it('値のない欄は「未取得」、空文字は空欄', () => {
    expect(csvCell(undefined)).toBe('未取得')
    expect(csvCell(null)).toBe('未取得')
    expect(csvCell(Number.NaN)).toBe('未取得')
    expect(csvCell('')).toBe('')
  })
  it('カンマ・引用符・改行を含む値を引用符で囲む', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('1行目\n2行目')).toBe('"1行目\n2行目"')
  })
  it('表の後に空行と注記を付け、CRLF で区切る', () => {
    const csv = toCsv({ header: ['名前', '値'], rows: [['=危険', 1]], notes: ['出典：テスト'] })
    expect(csv).toBe("名前,値\r\n'=危険,1\r\n\r\n出典：テスト\r\n")
  })
})

describe('CSV の表', () => {
  const r = (over: Partial<SearchResult>): SearchResult => ({ id: 'x', lang: 'ja', title: 'x', isDisambiguation: false, source: 'wikipedia-ja', ...over })
  it('検索結果：カテゴリーの判定失敗・項目なしを区別し、URL を付ける', () => {
    const t = searchResultsTable({
      query: '東京', lang: 'ja', fetchedAt: Date.UTC(2026, 11, 13),
      results: [r({ title: '東京都', qid: 'Q1490' }), r({ title: 'とうきょう' })],
      categoryOf: () => undefined, categoriesFailed: true, categoriesLoading: false,
    })
    expect(t.rows[0][4]).toBe('判定できませんでした')
    expect(t.rows[1][4]).toBe('判定できませんでした（ウィキデータの項目なし）')
    expect(t.rows[0][7]).toBe('https://ja.wikipedia.org/wiki/%E6%9D%B1%E4%BA%AC%E9%83%BD')
    expect(t.rows[1][8]).toBeUndefined()
    expect(t.notes?.join('\n')).toContain('CC BY-SA 4.0')
  })

  it('比較表：未取得は単位・時点も未取得、換算した値は登録値を書く', () => {
    const area: CompareProp = { pid: 'P2046', label: '面積', kind: 'quantity', unitGroup: 'area', definition: '' }
    const award: CompareProp = { pid: 'P166', label: '受賞数', kind: 'count', definition: '' }
    const t = compareTable(
      [{ qid: 'Q1', label: 'A' }, { qid: 'Q2', label: 'B' }],
      [
        { prop: area, cells: [{ kind: 'quantity', value: { amount: 1, unitQid: 'Q232291', unitLabel: '平方マイル', comparable: 2.589988, comparableKey: 'area' } }, undefined] },
        { prop: award, cells: [undefined, { kind: 'count', count: 3, items: [] }] },
      ],
      '2026-12-13T00:00:00Z', false,
    )
    const rowA = t.rows.find((x) => x[0] === 'A' && x[2] === '面積')!
    expect(rowA[4]).toBeCloseTo(2.589988)
    expect(rowA[5]).toBe('km²')
    expect(rowA[6]).toBe('時点未登録')
    expect(rowA[7]).toBe('1 平方マイル')
    const rowB = t.rows.find((x) => x[0] === 'B' && x[2] === '面積')!
    expect(rowB.slice(4, 7)).toEqual([undefined, undefined, undefined])
    // 受賞が未登録なら 0 件ではなく未取得
    expect(t.rows.find((x) => x[0] === 'A' && x[2] === '受賞数')![4]).toBeUndefined()
    expect(t.rows.find((x) => x[0] === 'B' && x[2] === '受賞数')![4]).toBe(3)
    expect(toCsv(t)).toContain('A,Q1,受賞数,P166,未取得,未取得,未取得')
  })

  it('条件検索・ランキング：値のない列は未取得', () => {
    const tpl = { id: 't', title: 'テスト', columns: [{ var: 'birth', label: '生年月日' }] } as unknown as QueryTemplate
    const q = queryResultsTable(tpl, [{ key: 'Q5', qid: 'Q5', label: '人', cells: {} }], 'ja', '2026-12-13T00:00:00Z', 'SELECT ?x WHERE {}')
    expect(q.header).toContain('生年月日')
    expect(q.rows[0][4]).toBeUndefined()
    expect(q.rows[0][5]).toBeUndefined()
    const rt = { label: '人口', description: '人口の多い国', unitLabel: '人' } as unknown as RankingTemplate
    const k = rankingTable(rt, [{ qid: 'Q17', title: '日本', value: 123, pointInTime: undefined }], 'ja', '2026-12-13T00:00:00Z')
    expect(k.rows[0]).toEqual([1, '日本', 'Q17', 123, '人', '時点未登録', 'https://ja.wikipedia.org/wiki/%E6%97%A5%E6%9C%AC', 'https://www.wikidata.org/wiki/Q17'])
  })
})

describe('JSON バックアップ', () => {
  const fav = (title: string, over: Partial<Favorite> = {}): Favorite => ({
    key: `ja:${title}`, lang: 'ja', title, category: 'person', addedAt: '2026-12-01T00:00:00.000Z', ...over,
  })

  it('書き出したものを読み込める（版番号・出典を含む）', () => {
    const file = buildBackup({ ...DEFAULT_SETTINGS, theme: 'dark' }, [fav('織田信長', { memo: 'メモ' })])
    expect(file.schemaVersion).toBe(BACKUP_SCHEMA_VERSION)
    expect(file.note).toContain('CC BY-SA')
    const r = parseBackup(JSON.stringify(file))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.settings?.theme).toBe('dark')
    expect(r.favorites[0].memo).toBe('メモ')
  })

  it('形式の違うファイル・新しい版・壊れた JSON を断る', () => {
    expect(parseBackup('{').ok).toBe(false)
    expect(parseBackup(JSON.stringify({ format: 'other', schemaVersion: 1 })).ok).toBe(false)
    const newer = parseBackup(JSON.stringify({ format: 'wiki-explorer/backup', schemaVersion: 99, favorites: [] }))
    expect(newer.ok === false && newer.error).toContain('新しい形式')
  })

  it('正しくないお気に入りは除いて件数を数え、key はファイルの値を使わない', () => {
    const r = parseBackup(JSON.stringify({
      format: 'wiki-explorer/backup', schemaVersion: 1,
      favorites: [
        { ...fav('A'), key: 'ja:偽物' },
        { ...fav(''), key: 'ja:' },
        { lang: 'xx', title: 'B' },
        { ...fav('C'), addedAt: 'いつか' },
        { ...fav('D'), memo: 'x'.repeat(501) },
      ],
    }))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.favorites.map((f) => f.key)).toEqual(['ja:A', 'ja:D'])
    expect(r.favorites[1].memo).toBeUndefined()
    expect(r.skipped).toBe(3)
  })

  it('同じ記事は二重に登録せず、今の登録にメモがなければファイルのメモを使う', () => {
    const current = [fav('A'), fav('B', { memo: '今のメモ' })]
    const incoming = [fav('A', { memo: '追加メモ' }), fav('B', { memo: '別のメモ' }), fav('C', { addedAt: '2026-12-10T00:00:00.000Z' })]
    const m = mergeFavorites(current, incoming)
    expect(m.added).toBe(1)
    expect(m.memoAdded).toBe(1)
    expect(m.list.map((f) => f.title)).toEqual(['C', 'A', 'B'])
    expect(m.list.find((f) => f.title === 'A')!.memo).toBe('追加メモ')
    expect(m.list.find((f) => f.title === 'B')!.memo).toBe('今のメモ')
  })
})

describe('取得データの一時保存の対象', () => {
  const q = (key: string, data: unknown, status = 'success') => ({ queryKey: [key], state: { status, data } })
  it('成功した結果だけを保存し、検索候補は保存しない', () => {
    expect(shouldPersistQuery(q('entity', { a: 1 }))).toBe(true)
    expect(shouldPersistQuery(q('entity', undefined, 'error'))).toBe(false)
    expect(shouldPersistQuery(q('entity', undefined, 'pending'))).toBe(false)
    expect(shouldPersistQuery(q('suggest', ['a']))).toBe(false)
  })
  it('一部の取得に失敗した結果は保存しない', () => {
    expect(hasPartialFailure({ warnings: ['Wikidata の取得に失敗しました'] })).toBe(true)
    expect(hasPartialFailure({ warnings: [] })).toBe(false)
    expect(hasPartialFailure({ failed: ['JPN'] })).toBe(true)
    expect(hasPartialFailure({ failed: [] })).toBe(false)
    expect(hasPartialFailure({ coordinatesFailed: true })).toBe(true)
    expect(hasPartialFailure({ pages: [{ results: [] }, { warnings: ['x'] }] })).toBe(true)
    expect(shouldPersistQuery(q('places', { places: [], coordinatesFailed: true }))).toBe(false)
  })
  it('件数の上限を超えたら新しいものを残す', () => {
    const list = [1, 5, 3].map((t) => ({ id: t, state: { dataUpdatedAt: t } }))
    expect(trimQueries(list, 2).map((x) => x.id)).toEqual([5, 3])
    expect(trimQueries(list, 5)).toBe(list)
  })
})

describe('PNG の文字の折り返し', () => {
  it('幅を超えたら次の行に送る', () => {
    expect(wrapText('あいうえおかき', 3, (s) => [...s].length)).toEqual(['あいう', 'えおか', 'き'])
    expect(wrapText('', 3, (s) => s.length)).toEqual([''])
  })
})
