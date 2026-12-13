import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getQueryTemplate, QUERY_TEMPLATES } from '../../src/config/queryTemplates'
import { buildQuery, QueryInputError, validateValues } from '../../src/services/query/sparqlBuilder'

const tpl = (id: string) => getQueryTemplate(id)!

/** 各テンプレートの初期値 */
function defaults(id: string): Record<string, string | undefined> {
  const t = tpl(id)
  return Object.fromEntries(t.params.map((p) => [p.id,
    p.type === 'entity' ? p.default?.qid : p.type === 'year' ? (p.default !== undefined ? String(p.default) : undefined) : p.default]))
}

describe('条件検索テンプレート', () => {
  it('すべてのテンプレートが初期値（または最小の入力）で組み立てられる', () => {
    for (const t of QUERY_TEMPLATES) {
      const v = defaults(t.id)
      if (t.id === 'people-multi') v.occupation = 'Q6625963'
      if (t.id === 'works-multi') v.creator = 'Q55400'
      const { query } = buildQuery(t, v)
      expect(query).toContain('?item')
      expect(query).not.toMatch(/\{\{|\[\[/) // 置き換え漏れがない
      expect(query).toMatch(/LIMIT 51 OFFSET 0/)
    }
  })

  it('QID 以外のエンティティ入力は拒否する（SPARQL に連結しない）', () => {
    const t = tpl('people-from-place')
    expect(() => buildQuery(t, { place: 'Q1 } . ?s ?p ?o . {' })).toThrow(QueryInputError)
    expect(() => buildQuery(t, { place: 'wd:Q1' })).toThrow(QueryInputError)
    expect(() => buildQuery(t, { place: 'Q0' })).toThrow(QueryInputError)
    expect(() => buildQuery(t, { place: '北海道' })).toThrow(QueryInputError)
  })

  it('年は範囲内の整数だけ受け付ける', () => {
    const t = tpl('games-released')
    expect(() => buildQuery(t, { from: '1990) || true || (1', to: '1995' })).toThrow(QueryInputError)
    expect(() => buildQuery(t, { from: '1990.5', to: '1995' })).toThrow(QueryInputError)
    expect(() => buildQuery(t, { from: '99999', to: '1995' })).toThrow(QueryInputError)
    expect(() => buildQuery(t, { from: '2000', to: '1990' })).toThrow(/から/)
    expect(buildQuery(t, { from: '1990', to: '1995' }).query).toContain('YEAR(?released) >= 1990 && YEAR(?released) <= 1995')
  })

  it('選択肢は定義された値だけ', () => {
    const t = tpl('nobel-laureates')
    expect(() => buildQuery(t, { prize: 'Q5' })).toThrow(QueryInputError)
    expect(buildQuery(t, { prize: 'Q44585' }).query).toContain('ps:P166 wd:Q44585')
  })

  it('必須の入力と「1 つ以上」の条件を確認する', () => {
    expect(() => validateValues(tpl('director-works'), {})).toThrow(/監督/)
    expect(() => validateValues(tpl('people-multi'), { bornFrom: '1900' })).toThrow(/1 つ以上/)
  })

  it('任意の条件は入力があるときだけ加える', () => {
    const t = tpl('world-heritage')
    expect(buildQuery(t, {}).query).not.toContain('wdt:P17 wd:')
    expect(buildQuery(t, { country: 'Q17' }).query).toContain('?item wdt:P17 wd:Q17 .')
    const w = tpl('works-multi')
    expect(buildQuery(w, { creator: 'Q55400' }).query).not.toContain('HAVING')
    expect(buildQuery(w, { creator: 'Q55400', from: '1990' }).query).toContain('HAVING (YEAR(?released) >= 1990)')
  })

  it('ページ送りは OFFSET で指定する', () => {
    expect(buildQuery(tpl('world-heritage'), {}, 50).query).toContain('LIMIT 51 OFFSET 50')
  })

  // 開発時の確認用: DUMP_QUERIES にフォルダーを指定すると、各テンプレートの SPARQL をファイルに書き出す
  it.runIf(!!process.env.DUMP_QUERIES)('SPARQL を書き出す', () => {
    for (const t of QUERY_TEMPLATES) {
      const v = defaults(t.id)
      if (t.id === 'people-multi') { v.occupation = 'Q6625963'; v.citizenship = 'Q17' }
      if (t.id === 'works-multi') { v.creator = 'Q55400'; v.from = '1980' }
      writeFileSync(join(process.env.DUMP_QUERIES!, `${t.id}.rq`), buildQuery(t, v).query, 'utf8')
    }
  })
})
