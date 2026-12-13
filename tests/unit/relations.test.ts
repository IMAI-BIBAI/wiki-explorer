import { describe, expect, it } from 'vitest'
import { extractRelations, parseReferences, statementUrl } from '../../src/adapters/relations'
import { mergeRelationViews } from '../../src/features/entity/RelationsSection'
import { edgeLabelFrom, mergeExpansion, pickRelationTargets } from '../../src/features/graph/graphModel'
import { parseSparqlTime } from '../../src/services/wikidata/wikidata'
import type { RawStatement } from '../../src/services/wikidata/schemas'
import type { GraphNode, RelationView } from '../../src/types/models'

const GREG = 'http://www.wikidata.org/entity/Q1985727'
const item = (id: string) => ({ type: 'wikibase-entityid', value: { id } })
const st = (id: string, rank: RawStatement['rank'] = 'normal', extra: Partial<RawStatement> = {}): RawStatement => ({
  id: `Q1$${id}`, mainsnak: { snaktype: 'value', property: 'P', datavalue: item(id) }, rank, ...extra,
})

describe('ウィキデータの関係の取り出し', () => {
  it('関係のプロパティだけを取り出し、非推奨・値なし・自分自身は除く', () => {
    const rels = extractRelations({
      id: 'Q1',
      claims: {
        P22: [st('Q2')],
        P40: [st('Q3', 'preferred'), st('Q4', 'deprecated'), st('Q1')],
        P26: [{ mainsnak: { snaktype: 'somevalue', property: 'P26' }, rank: 'normal' }],
        P569: [{ mainsnak: { snaktype: 'value', property: 'P569', datavalue: { type: 'time', value: {} } }, rank: 'normal' }],
      },
    })
    expect(rels.map((r) => `${r.pid}:${r.object}:${r.rank}`)).toEqual(['P22:Q2:normal', 'P40:Q3:preferred'])
    expect(rels[0].subject).toBe('Q1')
  })

  it('期間（開始・終了）と出典を保持する', () => {
    const [r] = extractRelations({
      id: 'Q1',
      claims: {
        P26: [st('Q9', 'normal', {
          qualifiers: { P580: [{ snaktype: 'value', property: 'P580', datavalue: { type: 'time', value: { time: '+1561-00-00T00:00:00Z', precision: 9, calendarmodel: GREG } } }] },
          references: [
            { snaks: { P248: [{ snaktype: 'value', property: 'P248', datavalue: item('Q500') }], P813: [{ snaktype: 'value', property: 'P813', datavalue: { type: 'time', value: { time: '+2020-05-01T00:00:00Z', precision: 11, calendarmodel: GREG } } }] } },
            { snaks: { P143: [{ snaktype: 'value', property: 'P143', datavalue: item('Q177837') }] } },
            { snaks: {} },
          ],
        })],
      },
    })
    expect(r.start).toMatchObject({ year: 1561, precision: 9 })
    expect(r.start?.month).toBeUndefined() // 年までの精度なら月を補わない
    expect(r.referenceCount).toBe(3)
    expect(r.sources).toHaveLength(2) // 内容のない参照は出典として表示しない
    expect(r.sources?.[0].statedIn?.qid).toBe('Q500')
    expect(r.sources?.[1].importedFrom?.qid).toBe('Q177837')
  })

  it('参照 URL は文字列のときだけ使う', () => {
    expect(parseReferences([{ snaks: { P854: [{ snaktype: 'value', property: 'P854', datavalue: { type: 'string', value: 'https://example.org/a' } }] } }])[0].url)
      .toBe('https://example.org/a')
  })

  it('文の確認用 URL', () => {
    expect(statementUrl({ subject: 'Q1', pid: 'P22', object: 'Q2', rank: 'normal', referenceCount: 0, statementId: 'Q1$abc' }))
      .toBe('https://www.wikidata.org/wiki/Q1#Q1%24abc')
  })
})

describe('Query Service の時刻値', () => {
  it('グレゴリオ暦は精度を保って変換する', () => {
    expect(parseSparqlTime('1885-12-22T00:00:00Z', '11', GREG)).toMatchObject({ year: 1885, month: 12, day: 22 })
    expect(parseSparqlTime('1940-01-01T00:00:00Z', '9', GREG)?.month).toBeUndefined()
  })
  it('日までのユリウス暦は換算済みの値（グレゴリオ暦）をそのまま使う', () => {
    expect(parseSparqlTime('1543-02-10T00:00:00Z', '11', 'http://www.wikidata.org/entity/Q1985786'))
      .toMatchObject({ year: 1543, month: 2, day: 10, calendar: 'gregorian' })
  })
  it('月・年までのユリウス暦と紀元前は正確に復元できないので使わない', () => {
    expect(parseSparqlTime('1363-01-01T00:00:00Z', '9', 'http://www.wikidata.org/entity/Q1985786')).toBeUndefined()
    expect(parseSparqlTime('-0550-01-01T00:00:00Z', '9', GREG)).toBeUndefined()
  })
})

const view = (pid: string, other: string, direction: 'out' | 'in', label: string, title?: string): RelationView => ({
  relation: { subject: direction === 'out' ? 'Q1' : other, pid, object: direction === 'out' ? other : 'Q1', rank: 'normal', referenceCount: 0 },
  direction, label, group: 'family', other: { qid: other, label: other, title },
})

describe('関係の表示', () => {
  it('両方の項目に登録された同じ事実は 1 つにまとめる', () => {
    const merged = mergeRelationViews(
      [view('P26', 'Q2', 'out', '配偶者'), view('P361', 'Q5', 'out', '一部である対象')],
      [view('P26', 'Q2', 'in', '配偶者'), view('P527', 'Q5', 'in', '一部である対象'), view('P40', 'Q3', 'in', '親')],
    )
    expect(merged.map((v) => `${v.direction}:${v.other.qid}`)).toEqual(['out:Q2', 'out:Q5', 'in:Q3'])
  })
})

const root: GraphNode = { id: 'ja:A', lang: 'ja', title: 'A', qid: 'Q1', depth: 0, isRoot: true, expanded: false, hidden: false }

describe('相関図への反映', () => {
  it('関係の種類ごとに順番に選び、既存の項目は選ばない', () => {
    const views = [view('P40', 'Q2', 'out', '子', 'B'), view('P40', 'Q3', 'out', '子', 'C'), view('P26', 'Q4', 'out', '配偶者', 'D'), view('P22', 'Q9', 'out', '父')]
    const picked = pickRelationTargets(views, new Set(['Q1', 'Q9']), 2)
    expect(picked.map((p) => p.qid)).toEqual(['Q2', 'Q4'])
  })

  it('記事がない項目は wd: のノードにし、関係線は主語→目的語の向きで実線にする', () => {
    const views = [view('P22', 'Q2', 'out', '父'), view('P40', 'Q3', 'in', '親', 'C')]
    const { nodes, edges, added } = mergeExpansion({ [root.id]: root }, {}, {
      fromId: root.id, lang: 'ja', views, newItems: views.map((v) => v.other), maxNodes: 200,
    })
    expect(added.sort()).toEqual(['ja:C', 'wd:Q2'])
    expect(nodes['wd:Q2'].noArticle).toBe(true)
    const es = Object.values(edges)
    expect(es.every((e) => e.kind === 'wikidata')).toBe(true)
    const father = es.find((e) => e.wikidata?.pid === 'P22')!
    expect([father.source, father.target]).toEqual(['ja:A', 'wd:Q2'])
    const child = es.find((e) => e.wikidata?.pid === 'P40')!
    expect([child.source, child.target]).toEqual(['ja:C', 'ja:A']) // C の子が A
    // A から見ると C は「親」、C から見ると A は「子」
    expect(edgeLabelFrom(child, 'ja:A')).toBe('親')
    expect(edgeLabelFrom(child, 'ja:C')).toBe('子')
  })

  it('同じ 2 項目の同じ種類の関係は 1 本だけにする（A の子 B と B の父 A）', () => {
    const views = [view('P40', 'Q2', 'out', '子', 'B'), view('P22', 'Q2', 'in', '子', 'B')]
    const { edges } = mergeExpansion({ [root.id]: root }, {}, { fromId: root.id, lang: 'ja', views, newItems: [views[0].other], maxNodes: 200 })
    expect(Object.values(edges)).toHaveLength(1)
  })

  it('ノード数の上限を超えて追加しない', () => {
    const views = [view('P40', 'Q2', 'out', '子', 'B'), view('P40', 'Q3', 'out', '子', 'C')]
    const { added } = mergeExpansion({ [root.id]: root }, {}, { fromId: root.id, lang: 'ja', views, newItems: views.map((v) => v.other), maxNodes: 2 })
    expect(added).toHaveLength(1)
  })
})
