import { describe, expect, it } from 'vitest'
import {
  addEntityNode, addGroupNode, addMemoNode, addUserEdge, createMap, exportMapFile, KM_LIMITS, KmLimitError,
  mapFromGraph, moveNodes, parseMapFile, removeNode, renameMap, sanitizeMap, updateEdge, updateNode, type KnowledgeMap,
} from '../../src/features/knowledge-map/model'

const P = { x: 0, y: 0 }

function sample() {
  let m = createMap('テスト')
  const a = addEntityNode(m, { qid: 'Q171411', label: '織田信長', title: '織田信長', lang: 'ja' }, P); m = a.map
  const b = addMemoNode(m, { x: 100, y: 0 }); m = b.map
  const g = addGroupNode(m, { x: 0, y: 200 }); m = g.map
  return { m, a: a.id, b: b.id, g: g.id }
}

describe('知識マップ：項目の追加', () => {
  it('同じ QID の項目は二重に追加しない', () => {
    const { m, a } = sample()
    const r = addEntityNode(m, { qid: 'Q171411', label: '別名' }, P)
    expect(r.existed).toBe(true)
    expect(r.id).toBe(a)
    expect(r.map.nodes).toHaveLength(3)
  })
  it('メモとグループは利用者が作成した情報（origin: user）になる', () => {
    const { m, b, g } = sample()
    expect(m.nodes.find((n) => n.id === b)).toMatchObject({ kind: 'memo', origin: 'user' })
    expect(m.nodes.find((n) => n.id === g)).toMatchObject({ kind: 'group', origin: 'user' })
    expect(m.nodes[0].origin).toBe('public')
  })
  it('上限を超えると KmLimitError', () => {
    let m = createMap()
    m = { ...m, nodes: Array.from({ length: KM_LIMITS.nodes }, (_, i) => ({ id: `n${i}`, kind: 'memo' as const, label: '', color: 'blue' as const, x: 0, y: 0, origin: 'user' as const })) }
    expect(() => addMemoNode(m, P)).toThrow(KmLimitError)
  })
})

describe('知識マップ：関係線', () => {
  it('利用者の関係線を追加でき、自分自身・グループ・重複は拒否する', () => {
    const { m, a, b, g } = sample()
    const r = addUserEdge(m, a, b, '参考')
    expect(r.id).toBeDefined()
    expect(r.map.edges[0]).toMatchObject({ origin: 'user', label: '参考' })
    expect(addUserEdge(r.map, a, b, '参考').reason).toMatch('既に')
    expect(addUserEdge(m, a, a).reason).toMatch('同じ項目')
    expect(addUserEdge(m, a, g).reason).toMatch('グループ')
    expect(addUserEdge(m, a, 'nope').reason).toMatch('見つかりません')
  })
  it('公開データの関係線の名前は変えない（メモは付けられる）', () => {
    const m = mapFromGraph('t', [{ id: 'x', title: 'A', qid: 'Q1', lang: 'ja' }, { id: 'y', title: 'B', qid: 'Q2', lang: 'ja' }],
      [{ id: 'e', source: 'x', target: 'y', label: '父', kind: 'wikidata', pid: 'P22' }], {})
    const id = m.edges[0].id
    const next = updateEdge(m, id, { label: '書き換え', note: 'メモ' })
    expect(next.edges[0]).toMatchObject({ label: '父', note: 'メモ' })
  })
})

describe('知識マップ：変更・削除', () => {
  it('公開データの項目の名前は変えず、メモの名前は変えられる', () => {
    const { m, a, b } = sample()
    const n = updateNode(updateNode(m, a, { label: 'X' }), b, { label: '自分のメモ' })
    expect(n.nodes.find((x) => x.id === a)!.label).toBe('織田信長')
    expect(n.nodes.find((x) => x.id === b)!.label).toBe('自分のメモ')
  })
  it('グループに入れられるのはグループ以外の項目だけ', () => {
    const { m, a, g } = sample()
    const g2 = addGroupNode(m, P)
    let n = updateNode(g2.map, a, { parent: g })
    expect(n.nodes.find((x) => x.id === a)!.parent).toBe(g)
    n = updateNode(n, g2.id, { parent: g })
    expect(n.nodes.find((x) => x.id === g2.id)!.parent).toBeUndefined()
    n = updateNode(n, a, { parent: a })
    expect(n.nodes.find((x) => x.id === a)!.parent).toBeUndefined()
  })
  it('項目を消すと関係線も消え、グループを消すと中の項目はグループから外れる', () => {
    const { m, a, b, g } = sample()
    let n = addUserEdge(m, a, b).map
    n = updateNode(n, b, { parent: g })
    n = removeNode(n, a)
    expect(n.edges).toHaveLength(0)
    n = removeNode(n, g)
    expect(n.nodes.find((x) => x.id === b)!.parent).toBeUndefined()
  })
  it('移動は有限の座標だけ反映する', () => {
    const { m, a, b } = sample()
    const n = moveNodes(m, [{ id: a, x: 5, y: 6 }, { id: b, x: Number.NaN, y: 1 }])
    expect(n.nodes.find((x) => x.id === a)).toMatchObject({ x: 5, y: 6 })
    expect(n.nodes.find((x) => x.id === b)).toMatchObject({ x: 100, y: 0 })
  })
  it('タイトルは上限で切る', () => {
    expect(renameMap(createMap(), 'あ'.repeat(300)).title).toHaveLength(KM_LIMITS.title)
  })
})

describe('知識マップ：相関図から作る', () => {
  it('関係の種類（情報源）を保ち、位置・不正な QID/PID・記事なしを扱う', () => {
    const m = mapFromGraph('t',
      [{ id: 'x', title: 'A', qid: 'Q1', lang: 'ja' }, { id: 'y', title: 'B', qid: 'bad', lang: 'ja', noArticle: true }],
      [
        { id: 'e1', source: 'x', target: 'y', label: 'リンク', kind: 'wikipedia' },
        { id: 'e2', source: 'x', target: 'y', label: '父', kind: 'wikidata', pid: 'P22;DROP' },
        { id: 'e3', source: 'x', target: 'z', label: '外', kind: 'wikidata' },
      ],
      { x: { x: 10, y: 20 } })
    expect(m.nodes[0]).toMatchObject({ qid: 'Q1', x: 10, y: 20, title: 'A', origin: 'public' })
    expect(m.nodes[1].qid).toBeUndefined()
    expect(m.nodes[1].title).toBeUndefined()
    expect(m.edges.map((e) => e.origin)).toEqual(['wikipedia', 'wikidata'])
    expect(m.edges[1].pid).toBeUndefined()
  })
})

describe('知識マップ：JSON の書き出し・読み込み', () => {
  it('書き出したものを読み込むと、新しい ID の同じ内容になる', () => {
    const { m, a, b } = sample()
    const src = addUserEdge(m, a, b).map
    const r = parseMapFile(JSON.stringify(exportMapFile(src)))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.map.id).not.toBe(src.id)
    expect(r.map.nodes).toEqual(src.nodes)
    expect(r.map.edges).toEqual(src.edges)
  })
  it('形式違い・新しい版・壊れた内容は読み込まない', () => {
    expect(parseMapFile('{').ok).toBe(false)
    expect(parseMapFile(JSON.stringify({ format: 'other', schemaVersion: 1, map: {} })).ok).toBe(false)
    const { m } = sample()
    expect(parseMapFile(JSON.stringify({ ...exportMapFile(m), schemaVersion: 99 })).ok).toBe(false)
    const broken = exportMapFile({ ...m, nodes: [{ ...m.nodes[0], x: 'a' }] } as unknown as KnowledgeMap)
    expect(parseMapFile(JSON.stringify(broken)).ok).toBe(false)
  })
  it('存在しない項目への線・不正なグループ所属・重複 ID を取り除く', () => {
    const { m, a, b, g } = sample()
    const dirty: KnowledgeMap = {
      ...m,
      nodes: [...m.nodes, { ...m.nodes[0] }, { ...m.nodes[1], id: 'm2', parent: a }],
      edges: [
        { id: 'e1', source: a, target: 'ghost', label: '', origin: 'user' },
        { id: 'e2', source: a, target: g, label: '', origin: 'user' },
        { id: 'e3', source: a, target: b, label: '', origin: 'user' },
        { id: 'e3', source: a, target: b, label: '', origin: 'user' },
      ],
    }
    const s = sanitizeMap(dirty)
    expect(s.nodes).toHaveLength(4)
    expect(s.nodes.find((n) => n.id === 'm2')!.parent).toBeUndefined()
    expect(s.edges.map((e) => e.id)).toEqual(['e3'])
  })
})
