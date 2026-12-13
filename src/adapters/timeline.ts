import type { RawEntity, RawSnak, RawStatement } from '../services/wikidata/schemas'
import type { WikiTime } from '../types/models'
import { parseWikiTime } from '../utils/date'
import { timeSpan } from '../utils/timeScale'
import { selectStatements } from './wikidataProperties'

// ウィキデータの文から年表の出来事を取り出す（要件 6.6）。
// 日付は取得した精度のまま保持し、月日を補ったり、終わりのない期間を「現在まで」にしたりしない。

export type TimelineKind = 'life' | 'organization' | 'work' | 'position' | 'award' | 'event' | 'membership' | 'family'

/** 出来事の種類（絞り込み・色分け） */
export const TIMELINE_KINDS: Record<TimelineKind, { label: string; color: string }> = {
  life: { label: '誕生・死去', color: '#e11d48' },
  organization: { label: '設立・解散・開業', color: '#0891b2' },
  work: { label: '作品・公開', color: '#7c3aed' },
  position: { label: '役職（就任〜退任）', color: '#2563eb' },
  award: { label: '受賞', color: '#d97706' },
  event: { label: '出来事', color: '#059669' },
  membership: { label: '所属・学歴', color: '#64748b' },
  family: { label: '配偶者', color: '#db2777' },
}

/** 関係の相手（名称・説明・記事名は後から取得する） */
export interface TimelineOther {
  qid: string
  label?: string
  /** 相手側の項目の説明文（例: 徳川家康の側室）。登録された文章をそのまま表示する */
  description?: string
  /** 表示中の言語のウィキペディア記事名 */
  title?: string
}

/**
 * 日付を相手側の項目から得た出来事の、関係の登録場所。
 * 例: 戦いの項目に「参加者（P710）：徳川家康」と登録され、日付はその戦いの項目の時点（P585）。
 */
export interface TimelineVia {
  /** 関係のプロパティ（P710 = 参加者、P607 = 参加した戦争、P1344 = 参加した出来事） */
  pid: string
  /** 関係が登録されている項目 */
  subject: string
  statementId?: string
}
export const TIMELINE_KIND_ORDER = Object.keys(TIMELINE_KINDS) as TimelineKind[]

export interface TimelineEvent {
  id: string
  kind: TimelineKind
  /** 表示名（例: 誕生、役職、受賞） */
  label: string
  /** 関係の相手（役職・賞・作品など） */
  other?: TimelineOther
  /** 日付を相手側の項目から得た場合の、関係の登録場所 */
  via?: TimelineVia
  /** 時点、または期間の始まり。期間の始まりが未取得の場合は終わりの時点 */
  start: WikiTime
  /** 期間の終わり（取得できた場合だけ） */
  end?: WikiTime
  /** 期間のある関係で、どちらか一方の日付だけが取得できた */
  partial?: 'start-only' | 'end-only'
  pid: string
  /** 文が登録されている項目 */
  subject: string
  statementId?: string
  rank: 'preferred' | 'normal'
  referenceCount: number
}

/** 日付が登録されていない関係（年表には置かず、一覧で知らせる） */
export interface UndatedItem {
  kind: TimelineKind
  label: string
  pid: string
  other?: TimelineOther
}

/** この項目自身の日付（項目に直接登録された時刻値） */
export const SELF_DATE_PROPS: Array<{ pid: string; kind: TimelineKind; label: string }> = [
  { pid: 'P569', kind: 'life', label: '誕生' },
  { pid: 'P570', kind: 'life', label: '死去' },
  { pid: 'P571', kind: 'organization', label: '設立・成立' },
  { pid: 'P576', kind: 'organization', label: '解散・廃止' },
  { pid: 'P1619', kind: 'organization', label: '開業・開通' },
  { pid: 'P3999', kind: 'organization', label: '閉鎖' },
  { pid: 'P577', kind: 'work', label: '公開・発売' },
  { pid: 'P580', kind: 'event', label: '開始' },
  { pid: 'P582', kind: 'event', label: '終了' },
  { pid: 'P585', kind: 'event', label: '時点' },
]

/** 限定情報（開始 P580・終了 P582・時点 P585）の日付を使う関係 */
export const QUALIFIED_PROPS: Array<{ pid: string; kind: TimelineKind; label: string }> = [
  { pid: 'P39', kind: 'position', label: '役職' },
  { pid: 'P35', kind: 'position', label: '元首' },
  { pid: 'P6', kind: 'position', label: '政府の長' },
  { pid: 'P1037', kind: 'position', label: '指導者・代表' },
  { pid: 'P166', kind: 'award', label: '受賞' },
  { pid: 'P793', kind: 'event', label: '主な出来事' },
  // ウィキデータでは側室なども配偶者（P26）として登録されていることがある
  { pid: 'P26', kind: 'family', label: '配偶者' },
  { pid: 'P69', kind: 'membership', label: '学歴' },
  { pid: 'P108', kind: 'membership', label: '勤務' },
  { pid: 'P463', kind: 'membership', label: '所属' },
  { pid: 'P102', kind: 'membership', label: '所属政党' },
  { pid: 'P54', kind: 'membership', label: '所属チーム' },
]

/** 主な作品（作品の項目の公開日 P577・成立 P571 を読む） */
export const WORK_PID = 'P800'

/** この項目に登録された「参加した戦争・出来事」（日付は相手の項目から読む） */
export const PARTICIPATION_PIDS = ['P607', 'P1344'] as const
/** 相手側の項目に登録された「参加者」（戦い・会議などの項目から、この項目への関係） */
export const PARTICIPANT_PID = 'P710'
export const PARTICIPATION_LABEL = '参加した戦い・出来事'

const QID = /^Q[1-9]\d*$/

const timeOf = (snak: RawSnak | undefined): WikiTime | undefined =>
  snak?.snaktype === 'value' && snak.datavalue?.type === 'time' ? parseWikiTime(snak.datavalue.value) : undefined

const entityOf = (snak: RawSnak | undefined): string | undefined => {
  if (snak?.snaktype !== 'value' || snak.datavalue?.type !== 'wikibase-entityid') return undefined
  const id = (snak.datavalue.value as { id?: unknown })?.id
  return typeof id === 'string' && QID.test(id) ? id : undefined
}

const qualifier = (st: RawStatement, pid: string) => timeOf(st.qualifiers?.[pid]?.[0])

export interface ExtractedTimeline {
  events: TimelineEvent[]
  undated: UndatedItem[]
  /** 名称・記事名の取得が必要な QID（役職・賞など） */
  otherQids: string[]
  /** 公開日を調べる作品の QID */
  workQids: string[]
  /** 日付を相手の項目から読む「参加した戦争・出来事」（この項目に登録された関係） */
  participations: Array<{ qid: string; via: TimelineVia }>
}

export function extractTimeline(entity: RawEntity): ExtractedTimeline {
  const events: TimelineEvent[] = []
  const undated: UndatedItem[] = []
  const others = new Set<string>()
  const base = (st: RawStatement, pid: string) => ({
    pid,
    subject: entity.id,
    statementId: st.id,
    rank: st.rank === 'preferred' ? 'preferred' as const : 'normal' as const,
    referenceCount: st.references?.length ?? 0,
  })

  // この項目自身の日付: 推奨ランクがあればそれだけ、なければ通常ランク（生年月日に諸説ある場合は複数表示）
  for (const def of SELF_DATE_PROPS) {
    for (const st of selectStatements(entity.claims?.[def.pid], def.pid)) {
      const t = timeOf(st.mainsnak)
      if (!t) continue
      events.push({ id: `${entity.id}:${st.id ?? def.pid}:${events.length}`, kind: def.kind, label: def.label, start: t, ...base(st, def.pid) })
    }
  }

  // 期間・時点のある関係: 役職・受賞などは複数あり得るため通常ランクも使う（非推奨は使わない）
  for (const def of QUALIFIED_PROPS) {
    for (const st of entity.claims?.[def.pid] ?? []) {
      if (st.rank === 'deprecated') continue
      const object = entityOf(st.mainsnak)
      if (!object) continue
      others.add(object)
      const other = { qid: object }
      const start = qualifier(st, 'P580')
      const end = qualifier(st, 'P582')
      const pit = qualifier(st, 'P585')
      const id = `${entity.id}:${st.id ?? def.pid}:${events.length}`
      if (start && end) events.push({ id, kind: def.kind, label: def.label, other, start, end, ...base(st, def.pid) })
      else if (start) events.push({ id, kind: def.kind, label: def.label, other, start, partial: 'start-only', ...base(st, def.pid) })
      else if (end) events.push({ id, kind: def.kind, label: def.label, other, start: end, partial: 'end-only', ...base(st, def.pid) })
      else if (pit) events.push({ id, kind: def.kind, label: def.label, other, start: pit, ...base(st, def.pid) })
      else undated.push({ kind: def.kind, label: def.label, pid: def.pid, other })
    }
  }

  const workQids: string[] = []
  for (const st of entity.claims?.[WORK_PID] ?? []) {
    if (st.rank === 'deprecated') continue
    const w = entityOf(st.mainsnak)
    if (w && !workQids.includes(w)) workQids.push(w)
  }

  // 参加した戦争・出来事: 文に日付があればそれを使い、なければ相手の項目の日付を後で読む
  const participations: ExtractedTimeline['participations'] = []
  for (const pid of PARTICIPATION_PIDS) {
    for (const st of entity.claims?.[pid] ?? []) {
      if (st.rank === 'deprecated') continue
      const object = entityOf(st.mainsnak)
      if (!object || participations.some((p) => p.qid === object)) continue
      const start = qualifier(st, 'P580') ?? qualifier(st, 'P585')
      if (start) {
        others.add(object)
        events.push({
          id: `${entity.id}:${st.id ?? pid}:${events.length}`, kind: 'event', label: PARTICIPATION_LABEL,
          other: { qid: object }, start, end: qualifier(st, 'P582'), ...base(st, pid),
        })
      } else {
        participations.push({ qid: object, via: { pid, subject: entity.id, statementId: st.id } })
      }
    }
  }

  return { events: sortEvents(events), undated, otherQids: [...others], workQids, participations }
}

/**
 * 戦い・会議などの項目の日付から「参加した戦い・出来事」を作る。
 * 時点（P585）、なければ開始（P580）〜終了（P582）を使う。日付がなければ undefined（推測しない）。
 * 出来事の文（subject・statementId）は日付の文を指し、関係の登録場所は via に入れる。
 */
export function participationEvent(item: RawEntity, via: TimelineVia): TimelineEvent | undefined {
  const pick = (pid: string) => selectStatements(item.claims?.[pid], pid)
    .map((s) => ({ s, t: timeOf(s.mainsnak) }))
    .filter((x): x is { s: RawStatement; t: WikiTime } => !!x.t)
    .sort((a, b) => timeSpan(a.t)[0] - timeSpan(b.t)[0])[0]
  const pit = pick('P585')
  const start = pit ? undefined : pick('P580')
  const chosen = pit ?? start
  if (!chosen) return undefined
  const end = start ? pick('P582') : undefined
  const pid = pit ? 'P585' : 'P580'
  return {
    id: `${item.id}:${chosen.s.id ?? pid}:${via.pid}`,
    kind: 'event',
    label: PARTICIPATION_LABEL,
    other: { qid: item.id },
    via,
    start: chosen.t,
    end: end?.t,
    pid,
    subject: item.id,
    statementId: chosen.s.id,
    rank: chosen.s.rank === 'preferred' ? 'preferred' : 'normal',
    referenceCount: chosen.s.references?.length ?? 0,
  }
}

/** 作品の項目から公開日（P577、なければ成立 P571）の出来事を作る。日付がなければ undefined */
export function workEvent(work: RawEntity): TimelineEvent | undefined {
  for (const pid of ['P577', 'P571']) {
    const st = selectStatements(work.claims?.[pid], pid)
      .map((s) => ({ s, t: timeOf(s.mainsnak) }))
      .filter((x): x is { s: RawStatement; t: WikiTime } => !!x.t)
      // 公開日が国ごとに複数ある場合は、いちばん早いものを使う
      .sort((a, b) => timeSpan(a.t)[0] - timeSpan(b.t)[0])[0]
    if (!st) continue
    return {
      id: `${work.id}:${st.s.id ?? pid}`,
      kind: 'work',
      label: '作品',
      other: { qid: work.id },
      start: st.t,
      pid,
      subject: work.id,
      statementId: st.s.id,
      rank: st.s.rank === 'preferred' ? 'preferred' : 'normal',
      referenceCount: st.s.references?.length ?? 0,
    }
  }
  return undefined
}

export function sortEvents(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => timeSpan(a.start)[0] - timeSpan(b.start)[0])
}

/** 出来事が横軸で占める範囲 [始まり, 終わり) */
export function eventSpan(e: TimelineEvent): [number, number] {
  const s = timeSpan(e.start)
  if (!e.end) return s
  const t = timeSpan(e.end)
  return [Math.min(s[0], t[0]), Math.max(s[1], t[1])]
}

/** ウィキデータで出来事の文を確認する URL */
export function eventStatementUrl(e: Pick<TimelineEvent, 'subject' | 'statementId' | 'pid'>): string {
  const base = `https://www.wikidata.org/wiki/${e.subject}`
  return e.statementId ? `${base}#${encodeURIComponent(e.statementId)}` : `${base}#${e.pid}`
}
