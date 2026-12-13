// 条件検索テンプレートから SPARQL を組み立てる（要件 6.10）。
// 利用者の入力はそのまま連結せず、QID・年・選択肢の形式を検証した値だけを埋め込む。

import type { QueryTemplate } from '../../config/queryTemplates'

/** 入力値（URL の検索パラメーターと同じく文字列で受け取る） */
export type QueryValues = Record<string, string | undefined>

export class QueryInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'QueryInputError'
  }
}

const QID = /^Q[1-9]\d{0,11}$/
const YEAR = /^-?\d{1,4}$/
export const YEAR_RANGE = { min: 1, max: 2100 } as const

/** 入力値を検証し、SPARQL に埋め込む文字列（wd:Q… または整数）にする。未入力は undefined */
export function validateValues(t: QueryTemplate, values: QueryValues): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of t.params) {
    const v = values[p.id]?.trim()
    if (!v) {
      if (p.required) throw new QueryInputError(`「${p.label}」を指定してください`)
      continue
    }
    switch (p.type) {
      case 'entity':
        if (!QID.test(v)) throw new QueryInputError(`「${p.label}」は候補から選んでください`)
        out[p.id] = `wd:${v}`
        break
      case 'select':
        if (!p.options.some((o) => o.qid === v)) throw new QueryInputError(`「${p.label}」の値が正しくありません`)
        out[p.id] = `wd:${v}`
        break
      case 'year': {
        const n = Number(v)
        if (!YEAR.test(v) || !Number.isInteger(n) || n < YEAR_RANGE.min || n > YEAR_RANGE.max) {
          throw new QueryInputError(`「${p.label}」は ${YEAR_RANGE.min}〜${YEAR_RANGE.max} の西暦（数字）で指定してください`)
        }
        out[p.id] = String(n)
        break
      }
    }
  }
  if (t.atLeastOne && !t.atLeastOne.some((id) => out[id])) {
    const labels = t.params.filter((p) => t.atLeastOne!.includes(p.id)).map((p) => p.label)
    throw new QueryInputError(`次のうち 1 つ以上を指定してください：${labels.join('、')}`)
  }
  const years = t.params.filter((p) => p.type === 'year').map((p) => p.id)
  const [from, to] = [years.find((y) => /from/i.test(y)), years.find((y) => /to$/i.test(y))]
  if (from && to && out[from] && out[to] && Number(out[from]) > Number(out[to])) {
    throw new QueryInputError('期間の「から」が「まで」より後になっています')
  }
  return out
}

/** {{名前}} を検証済みの値に置き換える。定義されていない名前や未入力の値があれば誤りにする */
function fill(fragment: string, safe: Record<string, string>, t: QueryTemplate): string {
  return fragment.replace(/\{\{([a-zA-Z]+)\}\}/g, (_, name: string) => {
    if (!t.params.some((p) => p.id === name)) throw new Error(`テンプレート ${t.id} に未定義の入力 ${name} があります`)
    const v = safe[name]
    if (v === undefined) throw new Error(`テンプレート ${t.id} の入力 ${name} が未入力です`)
    return v
  })
}

/** [[名前]] を、入力がある場合だけ optional の断片に置き換える。[[range]] は having 条件をまとめた HAVING 句 */
function expand(text: string, safe: Record<string, string>, t: QueryTemplate): string {
  return text.replace(/\[\[([a-zA-Z]+)\]\]/g, (_, name: string) => {
    if (name === 'range') {
      const conds = Object.entries(t.having ?? {}).filter(([id]) => safe[id] !== undefined).map(([, c]) => fill(c, safe, t))
      return conds.length ? `HAVING (${conds.join(' && ')})` : ''
    }
    const frag = t.optional?.[name]
    if (frag === undefined) throw new Error(`テンプレート ${t.id} に断片 ${name} がありません`)
    return safe[name] !== undefined ? fill(frag, safe, t) : ''
  })
}

export interface BuiltQuery {
  query: string
  /** 1 ページの件数（実際は 1 件多く取得して「さらに読み込む」の有無を判定する） */
  limit: number
}

export const PAGE_SIZE = 50

/** 検証済みの入力からテンプレートの SPARQL を組み立てる */
export function buildQuery(t: QueryTemplate, values: QueryValues, offset = 0, limit = PAGE_SIZE): BuiltQuery {
  const safe = validateValues(t, values)
  const off = Math.max(0, Math.floor(offset))
  const inner = fill(expand(t.inner, safe, t), safe, t)
  const outer = t.outer ? fill(t.outer, safe, t) : ''
  const select = ['?item', '?itemLabel', '?itemDescription', '?sl', '?jaTitle', '?enTitle', '?img']
  for (const c of t.columns) {
    if (c.type === 'date') select.push(`?${c.var}`, `?${c.var}P`, `?${c.var}C`)
    else if (c.type === 'entity') select.push(`?${c.var}`, `?${c.var}Label`)
    else if (c.type === 'relation') select.push(`?${c.var}`, '?dir')
    else select.push(`?${c.var}`)
  }
  const query = `SELECT ${select.join(' ')} WHERE {
  { ${inner}
    ORDER BY ${t.order} LIMIT ${limit + 1} OFFSET ${off} }
  OPTIONAL { ?jaA schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?jaTitle . }
  OPTIONAL { ?enA schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle . }
  OPTIONAL { ?item wdt:P18 ?img . }
  ${outer}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ja,en". }
}
ORDER BY ${t.order}`
  return { query, limit }
}

/** Wikidata Query Service の画面で同じ問い合わせを開く URL（出典の確認用） */
export const queryServiceUrl = (query: string) => `https://query.wikidata.org/#${encodeURIComponent(query)}`
