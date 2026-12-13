import { describe, expect, it } from 'vitest'
import { coordinateRowsOf, extractPlaceRefs, pickCoordinate, roleStatementUrl } from '../../src/adapters/places'
import type { RawEntity, RawStatement } from '../../src/services/wikidata/schemas'

const item = (id: string) => ({ snaktype: 'value', property: 'P', datavalue: { type: 'wikibase-entityid', value: { id } } })
const coord = (lat: number, lon: number, globe = 'http://www.wikidata.org/entity/Q2') =>
  ({ snaktype: 'value', property: 'P625', datavalue: { type: 'globecoordinate', value: { latitude: lat, longitude: lon, globe } } })
const st = (mainsnak: object, rank: RawStatement['rank'] = 'normal', id = 'Q1$x'): RawStatement => ({ id, rank, mainsnak } as RawStatement)

describe('pickCoordinate', () => {
  it('推奨ランクを優先し、なければ通常ランクの最初の値', () => {
    expect(pickCoordinate([
      { lat: 1, lon: 1, rank: 'normal' },
      { lat: 2, lon: 2, rank: 'preferred' },
    ]).coord).toEqual({ lat: 2, lon: 2 })
    expect(pickCoordinate([{ lat: 1, lon: 1, rank: 'normal' }, { lat: 3, lon: 3, rank: 'normal' }]).coord).toEqual({ lat: 1, lon: 1 })
  })

  it('地球以外の天体の座標は使わない', () => {
    const r = pickCoordinate([{ lat: 10, lon: 20, globe: 'Q405', rank: 'preferred' }])
    expect(r.coord).toBeUndefined()
    expect(r.otherGlobe).toBe(true)
    // 地球の座標があればそれを使う（天体の指定がないものは地球）
    expect(pickCoordinate([{ lat: 10, lon: 20, globe: 'Q405', rank: 'preferred' }, { lat: 35, lon: 139, rank: 'normal' }]).coord).toEqual({ lat: 35, lon: 139 })
  })

  it('座標がなければ未取得（推測しない）', () => {
    expect(pickCoordinate(undefined)).toEqual({ coord: undefined, otherGlobe: false })
    expect(pickCoordinate([{ lat: 120, lon: 0, rank: 'normal' }]).coord).toBeUndefined()
  })
})

describe('場所の関係', () => {
  const entity: RawEntity = {
    id: 'Q1',
    claims: {
      P19: [st(item('Q10'), 'normal', 'Q1$a')],
      P20: [st(item('Q10'), 'normal', 'Q1$b')],
      P937: [st(item('Q11'), 'normal'), st(item('Q12'), 'preferred')],
      P159: [st(item('Q13'), 'deprecated')],
      P625: [st(coord(35.36, 138.73)), st(coord(1, 1, 'http://www.wikidata.org/entity/Q405'), 'deprecated')],
    },
  }

  it('同じ場所の役割をまとめ、推奨ランクがあればそれだけを使う', () => {
    const refs = extractPlaceRefs(entity)
    expect(refs.get('Q10')?.map((r) => r.kind)).toEqual(['birth', 'death'])
    expect(refs.has('Q11')).toBe(false)
    expect(refs.get('Q12')?.[0].kind).toBe('work')
    expect(refs.has('Q13')).toBe(false) // 非推奨
  })

  it('自身の座標（非推奨は除く）と天体', () => {
    const rows = coordinateRowsOf(entity)
    expect(rows).toEqual([{ lat: 35.36, lon: 138.73, globe: 'Q2', rank: 'normal' }])
  })

  it('ウィキデータで確認する URL', () => {
    expect(roleStatementUrl({ kind: 'birth', pid: 'P19', subject: 'Q1', statementId: 'Q1$a' })).toBe('https://www.wikidata.org/wiki/Q1#Q1%24a')
  })
})
