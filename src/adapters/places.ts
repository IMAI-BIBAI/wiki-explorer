import type { RawEntity, RawStatement } from '../services/wikidata/schemas'
import type { CoordinateRow } from '../services/wikidata/wikidata'
import { selectStatements, snakToValue } from './wikidataProperties'

// ウィキデータの座標（P625）と、場所を表す関係から地図の地点を作る（要件 6.7）。
// 座標が取得できない地点は地図に置かず「座標未取得」として一覧に出す（推測で位置を決めない）。

export type PlaceKind =
  | 'self' | 'birth' | 'death' | 'residence' | 'work' | 'hq' | 'formation' | 'location' | 'narrative' | 'filming' | 'country' | 'graph'

export const PLACE_KINDS: Record<PlaceKind, { label: string; color: string }> = {
  self: { label: 'この項目の位置', color: '#ea580c' },
  birth: { label: '出生地', color: '#e11d48' },
  death: { label: '死没地', color: '#475569' },
  residence: { label: '居住地', color: '#db2777' },
  work: { label: '活動場所', color: '#2563eb' },
  hq: { label: '本社所在地', color: '#0891b2' },
  formation: { label: '設立地', color: '#0d9488' },
  location: { label: '所在地・発生場所', color: '#059669' },
  narrative: { label: '作品の舞台', color: '#7c3aed' },
  filming: { label: '撮影地', color: '#9333ea' },
  country: { label: '国（代表点）', color: '#a16207' },
  graph: { label: '相関図の項目', color: '#2563eb' },
}
export const PLACE_KIND_ORDER = Object.keys(PLACE_KINDS) as PlaceKind[]

/** 場所を表す関係（この項目が主語） */
export const PLACE_PROPS: Array<{ pid: string; kind: PlaceKind }> = [
  { pid: 'P19', kind: 'birth' },
  { pid: 'P20', kind: 'death' },
  { pid: 'P551', kind: 'residence' },
  { pid: 'P937', kind: 'work' },
  { pid: 'P159', kind: 'hq' },
  { pid: 'P740', kind: 'formation' },
  { pid: 'P276', kind: 'location' },
  { pid: 'P840', kind: 'narrative' },
  { pid: 'P915', kind: 'filming' },
  { pid: 'P17', kind: 'country' },
]

/** 地球の QID。座標の天体が地球以外（月・火星など）の値は地図に表示しない */
export const EARTH = 'Q2'

export interface Coordinate { lat: number; lon: number }

export interface PlaceRole {
  kind: PlaceKind
  pid?: string
  /** 文が登録されている項目と文 ID（ウィキデータで確認するため） */
  subject?: string
  statementId?: string
}

export interface MapPlace {
  qid: string
  label?: string
  description?: string
  /** 表示中の言語のウィキペディア記事名 */
  title?: string
  /** 地球上の座標。取得できなければ undefined */
  coord?: Coordinate
  /** 座標が地球以外の天体のものだった */
  otherGlobe?: boolean
  roles: PlaceRole[]
}

/**
 * 座標の文の一覧から、地図に使う 1 つを選ぶ。
 * 推奨ランクがあればそれを、なければ通常ランクの最初の値を使う。地球以外の座標は使わない。
 */
export function pickCoordinate(rows: CoordinateRow[] | undefined): { coord?: Coordinate; otherGlobe: boolean } {
  const usable = (rows ?? []).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon) && Math.abs(r.lat) <= 90)
  const earth = usable.filter((r) => !r.globe || r.globe === EARTH)
  const chosen = earth.find((r) => r.rank === 'preferred') ?? earth[0]
  return { coord: chosen ? { lat: chosen.lat, lon: chosen.lon } : undefined, otherGlobe: !chosen && usable.length > 0 }
}

/** エンティティの座標の文（P625）を CoordinateRow にする */
export function coordinateRowsOf(entity: RawEntity): CoordinateRow[] {
  const rows: CoordinateRow[] = []
  for (const st of selectStatements(entity.claims?.P625, 'P625')) {
    const v = snakToValue(st.mainsnak)
    if (v?.type === 'coordinate') rows.push({ lat: v.lat, lon: v.lon, globe: v.globe, rank: st.rank === 'preferred' ? 'preferred' : 'normal' })
  }
  return rows
}

const QID = /^Q[1-9]\d*$/

/** 場所を表す関係の相手（QID）と役割を取り出す。同じ場所の役割はまとめる */
export function extractPlaceRefs(entity: RawEntity): Map<string, PlaceRole[]> {
  const out = new Map<string, PlaceRole[]>()
  for (const def of PLACE_PROPS) {
    // 出生地などは推奨ランクがあればそれだけを使う（非推奨は使わない）
    const statements: RawStatement[] = selectStatements(entity.claims?.[def.pid], def.pid)
    for (const st of statements) {
      const v = snakToValue(st.mainsnak)
      if (v?.type !== 'entity' || !QID.test(v.qid) || v.qid === entity.id) continue
      const role: PlaceRole = { kind: def.kind, pid: def.pid, subject: entity.id, statementId: st.id }
      const list = out.get(v.qid)
      if (list) { if (!list.some((r) => r.kind === def.kind)) list.push(role) } else out.set(v.qid, [role])
    }
  }
  return out
}

/** 地点の役割を、ウィキデータで確認する URL にする */
export function roleStatementUrl(role: PlaceRole): string | undefined {
  if (!role.subject) return undefined
  const base = `https://www.wikidata.org/wiki/${role.subject}`
  return role.statementId ? `${base}#${encodeURIComponent(role.statementId)}` : role.pid ? `${base}#${role.pid}` : base
}
