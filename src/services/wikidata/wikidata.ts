import { ENDPOINTS } from '../../config/apiConfig'
import { fetchJson, mediaWikiUrl } from '../http/httpClient'
import { chunk, parseMediaWiki } from '../mediawiki'
import type { RelatedItem, Relation, WikiLang, WikiTime } from '../../types/models'
import { parseWikiTime } from '../../utils/date'
import { entitiesResponseSchema, searchEntitiesSchema, sparqlResponseSchema, type RawEntity } from './schemas'

export const isQid = (v: string): boolean => /^Q[1-9]\d*$/.test(v)

/** 1 件のエンティティ（名称・説明・文）を取得する */
export async function fetchEntity(qid: string, signal?: AbortSignal): Promise<RawEntity | undefined> {
  if (!isQid(qid)) return undefined
  const url = mediaWikiUrl(ENDPOINTS.wikidata, {
    action: 'wbgetentities',
    ids: qid,
    props: 'labels|descriptions|claims',
    languages: 'ja|en',
    // wbgetentities は formatversion=2 でも形式が変わらないが、統一のため指定のまま
  })
  const data = parseMediaWiki(entitiesResponseSchema, await fetchJson(url, { signal }))
  const e = data.entities[qid]
  return e && e.missing === undefined ? e : undefined
}

export const isPid = (v: string): boolean => /^P[1-9]\d*$/.test(v)

/** 複数のエンティティ（名称・文・記事名）をまとめて取得する（作品の公開日などに使う） */
export async function fetchEntities(qids: string[], lang: WikiLang, signal?: AbortSignal): Promise<Map<string, RawEntity>> {
  const ids = [...new Set(qids.filter(isQid))]
  const out = new Map<string, RawEntity>()
  for (const group of chunk(ids, 25)) {
    const url = mediaWikiUrl(ENDPOINTS.wikidata, {
      action: 'wbgetentities',
      ids: group.join('|'),
      props: 'labels|descriptions|claims|sitelinks',
      languages: 'ja|en',
      sitefilter: `${lang}wiki`,
    })
    const data = parseMediaWiki(entitiesResponseSchema, await fetchJson(url, { signal }))
    for (const [id, e] of Object.entries(data.entities)) if (e.missing === undefined) out.set(id, e)
  }
  return out
}

/** SPARQL の座標の行（1 つの文） */
export interface CoordinateRow {
  lat: number
  lon: number
  /** 天体の QID（未指定は地球） */
  globe?: string
  rank: 'preferred' | 'normal'
}

/**
 * 項目の座標（P625）を取得する。非推奨ランクは除く。どの値を使うかは呼び出し側で決める。
 * 応答は QID → 座標の文の一覧。座標のない項目は含まれない。
 */
export async function fetchCoordinates(qids: string[], signal?: AbortSignal): Promise<Map<string, CoordinateRow[]>> {
  const ids = [...new Set(qids.filter(isQid))]
  const out = new Map<string, CoordinateRow[]>()
  // 入力値は QID 形式であることを検証済み
  for (const group of chunk(ids, 100)) {
    const query = `SELECT ?item ?lat ?lon ?globe ?rank WHERE {
  VALUES ?item { ${group.map((q) => `wd:${q}`).join(' ')} }
  ?item p:P625 ?st . ?st wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  ?st psv:P625 ?v . ?v wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lon .
  OPTIONAL { ?v wikibase:geoGlobe ?globe . }
} LIMIT 2000`
    for (const b of await runSparql(query, signal)) {
      const item = qidFromUri(b.item?.value)
      const lat = Number(b.lat?.value), lon = Number(b.lon?.value)
      if (!item || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
      const row: CoordinateRow = {
        lat, lon,
        globe: b.globe?.value.match(/\/entity\/(Q\d+)$/)?.[1],
        rank: b.rank?.value.endsWith('PreferredRank') ? 'preferred' : 'normal',
      }
      const list = out.get(item)
      if (list) list.push(row); else out.set(item, [row])
    }
  }
  return out
}

/** QID・PID の一覧から表示名（日本語優先、なければ英語）を取得する */
export async function fetchLabels(qids: string[], signal?: AbortSignal): Promise<Map<string, string>> {
  const ids = [...new Set(qids.filter((x) => isQid(x) || isPid(x)))]
  const out = new Map<string, string>()
  for (const group of chunk(ids, 50)) {
    const url = mediaWikiUrl(ENDPOINTS.wikidata, {
      action: 'wbgetentities',
      ids: group.join('|'),
      props: 'labels',
      languages: 'ja|en',
    })
    const data = parseMediaWiki(entitiesResponseSchema, await fetchJson(url, { signal }))
    for (const [id, e] of Object.entries(data.entities)) {
      const label = e.labels?.ja?.value ?? e.labels?.en?.value
      if (label) out.set(id, label)
    }
  }
  return out
}

export interface ClassInfo {
  /** QID → 階層ごとのクラス QID の集合 [直接の分類, 1 階層上, 2 階層上] */
  levels: Map<string, Set<string>[]>
  /** QID → 画像（P18）のファイル名 */
  images: Map<string, string>
}

/**
 * 分類（P31）とその上位 2 階層（P279）、画像（P18）を 1 回の問い合わせで取得する。
 */
export async function fetchClassHierarchy(qids: string[], signal?: AbortSignal): Promise<ClassInfo> {
  const ids = [...new Set(qids.filter(isQid))]
  const out = new Map<string, Set<string>[]>()
  const images = new Map<string, string>()
  // 入力値は QID 形式であることを検証済み。文字列連結はこの検証の後に限る（要件 6.10）
  for (const group of chunk(ids, 25)) {
    const values = group.map((q) => `wd:${q}`).join(' ')
    const query = `SELECT ?item ?c0 ?c1 ?c2 ?img WHERE {
  VALUES ?item { ${values} }
  { ?item wdt:P31 ?c0 . OPTIONAL { ?c0 wdt:P279 ?c1 . OPTIONAL { ?c1 wdt:P279 ?c2 . } } }
  UNION
  { ?item wdt:P18 ?img . }
} LIMIT 4000`
    const url = `${ENDPOINTS.sparql}?format=json&query=${encodeURIComponent(query)}`
    const data = sparqlResponseSchema.parse(
      // 混雑時に長く待たせないよう、タイムアウト 20 秒・タイムアウト時の再試行なし（429 は Retry-After に従う）
      await fetchJson(url, { kind: 'sparql', signal, timeoutMs: 20_000, retries: 0, headers: { Accept: 'application/sparql-results+json' } }),
    )
    for (const b of data.results.bindings) {
      const item = qidFromUri(b.item?.value)
      if (!item) continue
      const img = b.img?.value.match(/Special:FilePath\/(.+)$/)?.[1]
      if (img && !images.has(item)) images.set(item, decodeURIComponent(img).replace(/_/g, ' '))
      let levels = out.get(item)
      if (!levels) out.set(item, (levels = [new Set(), new Set(), new Set()]))
      ;(['c0', 'c1', 'c2'] as const).forEach((k, i) => {
        const q = qidFromUri(b[k]?.value)
        if (q) levels![i].add(q)
      })
    }
  }
  return { levels: out, images }
}

function qidFromUri(uri?: string): string | undefined {
  const m = uri?.match(/\/entity\/(Q\d+)$/)
  return m?.[1]
}

export const wikidataUrl = (qid: string) => `https://www.wikidata.org/wiki/${qid}`

/**
 * 項目の名称・説明・ウィキペディア記事名（表示中の言語）をまとめて取得する。
 * 記事がない項目は title を持たない。
 */
export async function fetchItems(qids: string[], lang: WikiLang, signal?: AbortSignal): Promise<Map<string, RelatedItem>> {
  const ids = [...new Set(qids.filter(isQid))]
  const out = new Map<string, RelatedItem>()
  const site = `${lang}wiki`
  for (const group of chunk(ids, 50)) {
    const url = mediaWikiUrl(ENDPOINTS.wikidata, {
      action: 'wbgetentities',
      ids: group.join('|'),
      props: 'labels|descriptions|sitelinks',
      languages: 'ja|en',
      sitefilter: site,
    })
    const data = parseMediaWiki(entitiesResponseSchema, await fetchJson(url, { signal }))
    for (const [id, e] of Object.entries(data.entities)) {
      if (e.missing !== undefined) continue
      const other = lang === 'ja' ? 'en' : 'ja'
      out.set(id, {
        qid: id,
        label: e.labels?.[lang]?.value ?? e.labels?.[other]?.value,
        description: e.descriptions?.[lang]?.value ?? e.descriptions?.[other]?.value,
        title: e.sitelinks?.[site]?.title,
      })
    }
  }
  return out
}

/** SPARQL を実行する（入力値は呼び出し側で検証済みであること） */
export async function runSparql(query: string, signal?: AbortSignal, timeoutMs = 20_000) {
  const url = `${ENDPOINTS.sparql}?format=json&query=${encodeURIComponent(query)}`
  return sparqlResponseSchema.parse(
    await fetchJson(url, { kind: 'sparql', signal, timeoutMs, retries: 0, headers: { Accept: 'application/sparql-results+json' } }),
  ).results.bindings
}

const XSD_TIME = /^(\d{4,})-(\d{2})-(\d{2})T/

/**
 * SPARQL の時刻値を WikiTime にする。
 * Query Service はユリウス暦の値をグレゴリオ暦に換算して返す。日までの精度なら換算済みの値を
 * そのまま西暦（グレゴリオ暦）の日付として使う（詳細画面などの換算と同じ結果になる）。
 * 月・年までの精度のユリウス暦の値と紀元前（天文学的年代で返る）の値は、元の値を正確に復元できないため使わない。
 */
export function parseSparqlTime(value?: string, precision?: string, calendar?: string): WikiTime | undefined {
  if (!value) return undefined
  const p = Number(precision)
  if (!Number.isInteger(p)) return undefined
  const gregorian = !calendar || calendar.endsWith('/Q1985727')
  const julian = !!calendar && calendar.endsWith('/Q1985786')
  if (!gregorian && !(julian && p >= 11)) return undefined
  const m = value.match(XSD_TIME)
  if (!m) return undefined
  return parseWikiTime({ time: `+${m[1]}-${m[2]}-${m[3]}T00:00:00Z`, precision: p, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' })
}

const qualifierPattern = (pid: string, v: string) =>
  `OPTIONAL { ?st pqv:${pid} ?${v}N . ?${v}N wikibase:timeValue ?${v} ; wikibase:timePrecision ?${v}P ; wikibase:timeCalendarModel ?${v}C . }`

/**
 * 他の項目からこの項目への関係（この項目が目的語の文）を取得する。
 * 出典は件数だけ取得する（内容はウィキデータの文のページで確認できる）。
 */
export async function fetchIncomingRelations(qid: string, pids: readonly string[], limit: number, signal?: AbortSignal): Promise<Relation[]> {
  if (!isQid(qid)) return []
  const props = pids.filter(isPid)
  if (!props.length) return []
  // 入力値（QID・PID）は形式を検証済み
  const query = `SELECT ?s ?prop ?st ?rank ?start ?startP ?startC ?end ?endP ?endC ?pit ?pitP ?pitC (COUNT(DISTINCT ?ref) AS ?refs) WHERE {
  VALUES ?prop { ${props.map((p) => `wd:${p}`).join(' ')} }
  ?prop wikibase:claim ?claim ; wikibase:statementProperty ?ps .
  ?s ?claim ?st . ?st ?ps wd:${qid} ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  ${qualifierPattern('P580', 'start')}
  ${qualifierPattern('P582', 'end')}
  ${qualifierPattern('P585', 'pit')}
  OPTIONAL { ?st prov:wasDerivedFrom ?ref . }
} GROUP BY ?s ?prop ?st ?rank ?start ?startP ?startC ?end ?endP ?endC ?pit ?pitP ?pitC
LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`
  const rows = await runSparql(query, signal)
  const out: Relation[] = []
  const seen = new Set<string>()
  for (const b of rows) {
    const subject = qidFromUri(b.s?.value)
    const pid = b.prop?.value.match(/\/entity\/(P\d+)$/)?.[1]
    if (!subject || !pid || subject === qid) continue
    // 文の URI: http://www.wikidata.org/entity/statement/Q1-GUID → 文 ID "Q1$GUID"
    // 古い文では先頭が小文字の "q" のことがあるので、そのままの形で使う
    const stId = b.st?.value.match(/\/statement\/([Qq]\d+)-(.+)$/)
    const statementId = stId ? `${stId[1]}$${stId[2]}` : undefined
    const key = statementId ?? `${subject}|${pid}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      statementId,
      subject,
      pid,
      object: qid,
      rank: b.rank?.value.endsWith('PreferredRank') ? 'preferred' : 'normal',
      start: parseSparqlTime(b.start?.value, b.startP?.value, b.startC?.value),
      end: parseSparqlTime(b.end?.value, b.endP?.value, b.endC?.value),
      pointInTime: parseSparqlTime(b.pit?.value, b.pitP?.value, b.pitC?.value),
      referenceCount: Number(b.refs?.value ?? 0) || 0,
    })
  }
  return out
}

/**
 * 他の項目の「pid = この項目」の文を探す（例: 戦いの項目の 参加者 P710 = 徳川家康）。
 * 非推奨ランクは除く。戻り値は文が登録されている項目と文 ID。
 */
export async function fetchSubjectsWith(qid: string, pid: string, limit: number, signal?: AbortSignal): Promise<Array<{ subject: string; statementId?: string }>> {
  if (!isQid(qid) || !isPid(pid)) return []
  // 入力値（QID・PID）は形式を検証済み
  const query = `SELECT DISTINCT ?s ?st WHERE {
  ?s p:${pid} ?st . ?st ps:${pid} wd:${qid} ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
} LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`
  const out: Array<{ subject: string; statementId?: string }> = []
  for (const b of await runSparql(query, signal)) {
    const subject = qidFromUri(b.s?.value)
    if (!subject || subject === qid || out.some((o) => o.subject === subject)) continue
    const m = b.st?.value.match(/\/statement\/([Qq]\d+)-(.+)$/)
    out.push({ subject, statementId: m ? `${m[1]}$${m[2]}` : undefined })
  }
  return out
}

/** ウィキデータの項目を名前で検索する（条件検索の入力候補） */
export async function searchEntities(query: string, lang: WikiLang, signal?: AbortSignal): Promise<RelatedItem[]> {
  const q = query.trim()
  if (!q) return []
  const url = mediaWikiUrl(ENDPOINTS.wikidata, {
    action: 'wbsearchentities',
    search: q,
    language: lang,
    uselang: lang,
    type: 'item',
    limit: 10,
  })
  const data = parseMediaWiki(searchEntitiesSchema, await fetchJson(url, { signal }))
  return data.search
    .filter((s) => isQid(s.id))
    .map((s) => ({ qid: s.id, label: s.label ?? s.display?.label?.value, description: s.description ?? s.display?.description?.value }))
}
