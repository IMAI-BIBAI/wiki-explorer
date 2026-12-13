import type { EntityProperty, PropertyValue, WikiTime } from '../types/models'
import type { RawEntity, RawSnak, RawStatement } from '../services/wikidata/schemas'
import { parseWikiTime, wikiTimeSortKey } from '../utils/date'

/** 第 1 段階で詳細画面に表示する基本項目（表示順） */
export const BASIC_PROPERTIES: Array<{ pid: string; label: string; max?: number }> = [
  { pid: 'P31', label: '分類', max: 3 },
  { pid: 'P569', label: '生年月日' },
  { pid: 'P19', label: '出生地' },
  { pid: 'P570', label: '没年月日' },
  { pid: 'P20', label: '死没地' },
  { pid: 'P27', label: '国籍', max: 3 },
  { pid: 'P106', label: '職業', max: 4 },
  { pid: 'P571', label: '設立・成立' },
  { pid: 'P576', label: '解散・廃止' },
  { pid: 'P112', label: '創業者・設立者', max: 4 },
  { pid: 'P159', label: '本社所在地' },
  { pid: 'P17', label: '国' },
  { pid: 'P131', label: '所在地' },
  { pid: 'P36', label: '首都' },
  { pid: 'P1082', label: '人口' },
  { pid: 'P2046', label: '面積' },
  { pid: 'P2044', label: '標高' },
  { pid: 'P577', label: '公開日・発売日' },
  { pid: 'P50', label: '作者', max: 3 },
  { pid: 'P57', label: '監督', max: 3 },
  { pid: 'P136', label: 'ジャンル', max: 3 },
  { pid: 'P625', label: '座標' },
  { pid: 'P856', label: '公式サイト' },
]

const QUANTITY_PIDS = new Set(['P1082', 'P2046', 'P2044'])

export function snakToValue(snak: RawSnak): PropertyValue | undefined {
  if (snak.snaktype !== 'value' || !snak.datavalue) return undefined
  const v = snak.datavalue.value as Record<string, unknown> | string
  switch (snak.datavalue.type) {
    case 'wikibase-entityid': {
      const id = typeof v === 'object' ? v.id : undefined
      return typeof id === 'string' && /^Q\d+$/.test(id) ? { type: 'entity', qid: id } : undefined
    }
    case 'time': {
      const time = parseWikiTime(v)
      return time ? { type: 'time', time } : undefined
    }
    case 'quantity': {
      if (typeof v !== 'object') return undefined
      const amount = Number(v.amount)
      if (!Number.isFinite(amount)) return undefined
      const unit = typeof v.unit === 'string' ? v.unit.match(/\/(Q\d+)$/)?.[1] : undefined
      return { type: 'quantity', amount, unitQid: unit }
    }
    case 'globecoordinate': {
      if (typeof v !== 'object') return undefined
      const lat = Number(v.latitude), lon = Number(v.longitude)
      const globe = typeof v.globe === 'string' ? v.globe.match(/\/(Q\d+)$/)?.[1] : undefined
      return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 360
        ? { type: 'coordinate', lat, lon, globe }
        : undefined
    }
    case 'monolingualtext':
      return typeof v === 'object' && typeof v.text === 'string'
        ? { type: 'monolingual', value: v.text, lang: String(v.language ?? '') }
        : undefined
    case 'string':
      if (typeof v !== 'string') return undefined
      return snak.datatype === 'url' ? { type: 'url', value: v } : { type: 'string', value: v }
    default:
      return undefined
  }
}

function pointInTime(st: RawStatement): WikiTime | undefined {
  const q = st.qualifiers?.P585?.[0]
  return q?.datavalue ? parseWikiTime(q.datavalue.value) : undefined
}

/**
 * ランクの扱い: 推奨（preferred）があればそれだけを使い、なければ通常（normal）を使う。非推奨は使わない。
 * 人口などの数値で時点（P585）付きの値が複数ある場合は、最新の 1 件だけを表示する。
 */
export function selectStatements(statements: RawStatement[] | undefined, pid: string): RawStatement[] {
  const usable = (statements ?? []).filter((s) => s.rank !== 'deprecated')
  const preferred = usable.filter((s) => s.rank === 'preferred')
  let chosen = preferred.length ? preferred : usable
  if (QUANTITY_PIDS.has(pid) && chosen.length > 1) {
    const dated = chosen.filter((s) => pointInTime(s))
    if (dated.length) {
      dated.sort((a, b) => wikiTimeSortKey(pointInTime(b)!) - wikiTimeSortKey(pointInTime(a)!))
      chosen = [dated[0]]
    } else {
      chosen = [chosen[0]]
    }
  }
  return chosen
}

export interface ExtractedProperties {
  properties: EntityProperty[]
  /** 表示名の取得が必要な QID（値・単位） */
  referencedQids: string[]
  /** 省略した件数（pid → 件数） */
  omitted: Record<string, number>
}

export function extractBasicProperties(entity: RawEntity): ExtractedProperties {
  const properties: EntityProperty[] = []
  const referenced = new Set<string>()
  const omitted: Record<string, number> = {}
  for (const def of BASIC_PROPERTIES) {
    const statements = selectStatements(entity.claims?.[def.pid], def.pid)
    const max = def.max ?? 1
    let count = 0
    for (const st of statements) {
      const value = snakToValue(st.mainsnak)
      if (!value) continue
      if (count >= max) { omitted[def.pid] = (omitted[def.pid] ?? 0) + 1; continue }
      count++
      if (value.type === 'entity') referenced.add(value.qid)
      if (value.type === 'quantity' && value.unitQid) referenced.add(value.unitQid)
      properties.push({
        pid: def.pid,
        label: def.label,
        value,
        pointInTime: pointInTime(st),
        rank: st.rank === 'preferred' ? 'preferred' : 'normal',
      })
    }
  }
  return { properties, referencedQids: [...referenced], omitted }
}

export interface PropertyGroup {
  pid: string
  /** 表示名は後から取得する（未取得なら PID を表示） */
  label?: string
  values: EntityProperty[]
  /** 表示しきれなかった件数 */
  omitted: number
}

export interface AllProperties {
  groups: PropertyGroup[]
  referencedQids: string[]
  /** 外部 ID（各種データベースの識別子）の件数。一覧には含めない */
  externalIdCount: number
}

/**
 * すべての文を属性として取り出す（詳細属性表示）。
 * - 関係として別に表示するプロパティ（exclude）と外部 ID は含めない
 * - ランクの扱いは基本情報と同じ（推奨があればそれだけ、非推奨は使わない）
 */
export function extractAllProperties(entity: RawEntity, exclude: ReadonlySet<string>, maxPerProperty = 10): AllProperties {
  const groups: PropertyGroup[] = []
  const referenced = new Set<string>()
  let externalIdCount = 0
  for (const [pid, statements] of Object.entries(entity.claims ?? {})) {
    if (exclude.has(pid)) continue
    if (statements.some((s) => s.mainsnak.datatype === 'external-id')) { externalIdCount++; continue }
    const chosen = selectStatements(statements, pid)
    const values: EntityProperty[] = []
    let omitted = 0
    for (const st of chosen) {
      const value = snakToValue(st.mainsnak)
      if (!value) continue
      if (values.length >= maxPerProperty) { omitted++; continue }
      if (value.type === 'entity') referenced.add(value.qid)
      if (value.type === 'quantity' && value.unitQid) referenced.add(value.unitQid)
      values.push({ pid, label: pid, value, pointInTime: pointInTime(st), rank: st.rank === 'preferred' ? 'preferred' : 'normal' })
    }
    if (values.length) groups.push({ pid, values, omitted })
  }
  // PID の番号順（Wikidata の表示に近い並び）
  groups.sort((a, b) => Number(a.pid.slice(1)) - Number(b.pid.slice(1)))
  return { groups, referencedQids: [...referenced], externalIdCount }
}

/** 読み方（P1814: 仮名表記）。なければ undefined */
export function extractReading(entity: RawEntity): string | undefined {
  const st = selectStatements(entity.claims?.P1814, 'P1814')[0]
  const v = st ? snakToValue(st.mainsnak) : undefined
  return v?.type === 'string' ? v.value : undefined
}

/** 画像（P18）のファイル名。なければ undefined */
export function extractImageFile(entity: RawEntity): string | undefined {
  const st = selectStatements(entity.claims?.P18, 'P18')[0]
  const v = st?.mainsnak.datavalue?.value
  return typeof v === 'string' ? v : undefined
}

/** 取得した表示名を値に反映する */
export function applyLabels(props: EntityProperty[], labels: Map<string, string>): EntityProperty[] {
  return props.map((p) => {
    if (p.value.type === 'entity') return { ...p, value: { ...p.value, label: labels.get(p.value.qid) } }
    if (p.value.type === 'quantity' && p.value.unitQid) {
      return { ...p, value: { ...p.value, unitLabel: labels.get(p.value.unitQid) } }
    }
    return p
  })
}
