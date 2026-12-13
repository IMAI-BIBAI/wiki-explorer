// 年表の出来事を集める（ウィキデータの文 → 年表の共通形式）。

import {
  extractTimeline, PARTICIPANT_PID, PARTICIPATION_LABEL, participationEvent, sortEvents, workEvent,
  type TimelineEvent, type TimelineOther, type TimelineVia, type UndatedItem,
} from '../../adapters/timeline'
import type { RelatedItem, WikiLang } from '../../types/models'
import type { RawEntity } from '../wikidata/schemas'
import { fetchEntities, fetchEntity, fetchItems, fetchSubjectsWith, isQid } from '../wikidata/wikidata'

/** 公開日を調べる作品の上限（作品の多い人物で通信が増えすぎないように） */
export const WORK_LIMIT = 40
/** 日付を調べる「参加した戦い・出来事」の上限 */
export const PARTICIPATION_LIMIT = 60

export interface TimelineData {
  qid: string
  /** 項目の名称（表示中の言語、なければもう一方の言語） */
  label?: string
  /** 表示中の言語のウィキペディア記事名（取得できた場合） */
  title?: string
  events: TimelineEvent[]
  undated: UndatedItem[]
  /** 作品の数が上限を超えたため、一部の作品だけを調べた */
  worksTruncated: boolean
  /** 参加した戦い・出来事が上限を超えたため、一部だけを調べた */
  participationsTruncated: boolean
  warnings: string[]
  fetchedAt: string
}

export async function getTimeline(qid: string, lang: WikiLang, signal?: AbortSignal): Promise<TimelineData | undefined> {
  if (!isQid(qid)) return undefined
  const raw = await fetchEntity(qid, signal)
  if (!raw) return undefined
  const other = lang === 'ja' ? 'en' : 'ja'
  const ex = extractTimeline(raw)
  const warnings: string[] = []
  const warn = (msg: string) => () => { if (signal?.aborted) throw new DOMException('aborted', 'AbortError'); warnings.push(msg); return undefined }

  // 名称の取得は、参加した戦いの検索と並行して始める
  const itemsPromise = fetchItems([qid, ...ex.otherQids], lang, signal)
    .catch(warn('役職・賞などの名称を取得できませんでした（提供元の混雑など）'))

  // 相手側（戦い・会議などの項目）に「参加者：この項目」と登録された関係（Query Service。失敗しても他は表示する）
  const inverse = await fetchSubjectsWith(qid, PARTICIPANT_PID, PARTICIPATION_LIMIT + 1, signal)
    .catch(warn('他の項目に登録された「参加した戦い・出来事」を取得できませんでした（提供元の混雑など）'))
  const participations: Array<{ qid: string; via: TimelineVia }> = [...ex.participations]
  for (const s of inverse ?? []) {
    if (!participations.some((p) => p.qid === s.subject)) {
      participations.push({ qid: s.subject, via: { pid: PARTICIPANT_PID, subject: s.subject, statementId: s.statementId } })
    }
  }
  const partList = participations.slice(0, PARTICIPATION_LIMIT)
  const workQids = ex.workQids.slice(0, WORK_LIMIT)

  const [items, linked] = await Promise.all([
    itemsPromise,
    workQids.length || partList.length
      ? fetchEntities([...workQids, ...partList.map((p) => p.qid)], lang, signal)
        .catch(warn('作品の公開日・戦いなどの日付を取得できませんでした（提供元の混雑など）'))
      : Promise.resolve(new Map<string, RawEntity>()),
  ])
  const itemMap = items ?? new Map<string, RelatedItem>()

  const named = (o?: { qid: string }): TimelineOther | undefined => {
    if (!o) return undefined
    const it = itemMap.get(o.qid)
    return { qid: o.qid, label: it?.label, description: it?.description, title: it?.title }
  }
  const fromEntity = (id: string, ent?: RawEntity): TimelineOther => ({
    qid: id,
    label: ent?.labels?.[lang]?.value ?? ent?.labels?.[other]?.value,
    title: ent?.sitelinks?.[`${lang}wiki`]?.title,
  })
  const events = ex.events.map((e) => ({ ...e, other: named(e.other) }))
  const undated = ex.undated.map((u) => ({ ...u, other: named(u.other) }))

  if (linked) {
    for (const w of workQids) {
      const ent = linked.get(w)
      const ev = ent ? workEvent(ent) : undefined
      if (ev) events.push({ ...ev, other: fromEntity(w, ent) })
      else undated.push({ kind: 'work', label: '作品', pid: 'P800', other: fromEntity(w, ent) })
    }
    for (const p of partList) {
      const ent = linked.get(p.qid)
      const ev = ent ? participationEvent(ent, p.via) : undefined
      if (ev) events.push({ ...ev, other: fromEntity(p.qid, ent) })
      else undated.push({ kind: 'event', label: PARTICIPATION_LABEL, pid: p.via.pid, other: fromEntity(p.qid, ent) })
    }
  }

  return {
    qid,
    label: raw.labels?.[lang]?.value ?? raw.labels?.[other]?.value,
    title: itemMap.get(qid)?.title,
    events: sortEvents(events),
    undated,
    worksTruncated: ex.workQids.length > WORK_LIMIT,
    participationsTruncated: participations.length > PARTICIPATION_LIMIT,
    warnings,
    fetchedAt: new Date().toISOString(),
  }
}
