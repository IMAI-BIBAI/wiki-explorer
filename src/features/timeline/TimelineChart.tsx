import { forwardRef, useMemo } from 'react'
import { eventSpan, TIMELINE_KINDS, type TimelineEvent } from '../../adapters/timeline'
import { formatWikiTime } from '../../utils/date'
import { formatAxisYear, tickStep, ticks } from '../../utils/timeScale'

export interface TimelineRow {
  id: string
  title: string
  events: TimelineEvent[]
}

const LANE_H = 34
const AXIS_H = 28
const ROW_HEAD_H = 26
const ROW_GAP = 10
/** 点の出来事・短い期間の最小の幅（px） */
const MIN_MARK_W = 8
/** 横軸の右側に取る、名前を表示するための余白（px） */
export const LABEL_ROOM = 240

/** 出来事の表示名（例: 役職：江戸幕府将軍） */
export function eventTitle(e: TimelineEvent): string {
  const other = e.other ? e.other.title ?? e.other.label ?? e.other.qid : ''
  const base = other ? `${e.label}：${other}` : e.label
  return e.partial === 'start-only' ? `${base}（開始）` : e.partial === 'end-only' ? `${base}（終了）` : base
}

export function eventDateText(e: TimelineEvent): string {
  if (e.end) return `${formatWikiTime(e.start)} 〜 ${formatWikiTime(e.end)}`
  return formatWikiTime(e.start)
}

/** ラベルの幅の見積もり（全角を 12px として計算） */
const labelWidth = (s: string) => Math.min(320, [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0xff ? 12 : 7), 0) + 14)

interface Placed { e: TimelineEvent; x: number; w: number; boxW: number; lane: number }

/** 重ならないように段（レーン）を割り当てる */
function layoutRow(events: TimelineEvent[], x: (v: number) => number): { placed: Placed[]; lanes: number } {
  const laneEnds: number[] = []
  const placed: Placed[] = []
  const sorted = [...events].sort((a, b) => eventSpan(a)[0] - eventSpan(b)[0])
  for (const e of sorted) {
    const [s, t] = eventSpan(e)
    const x0 = x(s)
    const w = Math.max(MIN_MARK_W, x(t) - x0)
    const boxW = Math.max(w, labelWidth(eventTitle(e)))
    let lane = laneEnds.findIndex((end) => end + 6 <= x0)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(0) }
    laneEnds[lane] = x0 + boxW
    placed.push({ e, x: x0, w, boxW, lane })
  }
  return { placed, lanes: Math.max(1, laneEnds.length) }
}

/**
 * 年表の本体（横スクロール）。横軸は天文学的年で、紀元前と紀元後を連続して並べる。
 * 精度が年までの日付はその1年の幅、世紀などはその幅の帯で描く（月日を補わない）。
 */
export const TimelineChart = forwardRef<HTMLDivElement, {
  rows: TimelineRow[]
  domain: [number, number]
  pxPerYear: number
  selectedId?: string
  onSelect: (e: TimelineEvent) => void
}>(function TimelineChart({ rows, domain, pxPerYear, selectedId, onSelect }, ref) {
  const [d0, d1] = domain
  const width = Math.max(1, (d1 - d0) * pxPerYear)
  const x = (v: number) => (v - d0) * pxPerYear
  const step = tickStep(pxPerYear)
  const tickList = useMemo(() => ticks(d0, d1, step), [d0, d1, step])

  const laidOut = rows.map((r) => ({ row: r, ...layoutRow(r.events, x) }))
  let top = AXIS_H + 6
  const bands = laidOut.map((l) => {
    const band = { ...l, top, height: ROW_HEAD_H + l.lanes * LANE_H }
    top += band.height + ROW_GAP
    return band
  })
  const height = top + 4

  return (
    <div ref={ref} className="relative overflow-x-auto overflow-y-hidden rounded-xl" tabIndex={0} aria-label="年表（横にスクロールできます）">
      {/* 右端の出来事の名前が切れないよう、横軸の外側に余白を取る */}
      <div className="relative" style={{ width: width + LABEL_ROOM, height }}>
        {/* 目盛りと縦線 */}
        {tickList.map((t) => (
          <div key={t} className="pointer-events-none absolute top-0 h-full border-l border-slate-200 dark:border-white/10" style={{ left: x(t) }}>
            <span className="absolute left-1 top-1 whitespace-nowrap text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{formatAxisYear(t)}</span>
          </div>
        ))}
        <div className="pointer-events-none absolute inset-x-0 border-b border-slate-300 dark:border-white/20" style={{ top: AXIS_H }} />

        {bands.map(({ row, placed, top: bandTop, height: bandH }) => (
          <section key={row.id} className="absolute inset-x-0" style={{ top: bandTop, height: bandH }} aria-label={`${row.title}の年表`}>
            <div className="sticky left-0 z-10 inline-block max-w-[80vw] truncate rounded-md bg-slate-800/85 px-2 py-0.5 text-xs font-bold text-white dark:bg-white/15">
              {row.title}
            </div>
            {placed.map(({ e, x: ex, w, boxW, lane }) => {
              const color = TIMELINE_KINDS[e.kind].color
              const sel = e.id === selectedId
              const title = eventTitle(e)
              return (
                <button key={e.id} type="button" onClick={() => onSelect(e)} aria-pressed={sel}
                  aria-label={`${eventDateText(e)} ${title}`} title={`${eventDateText(e)}　${title}`}
                  className={`group absolute flex flex-col items-start rounded text-left outline-offset-2 ${sel ? 'z-20' : ''}`}
                  style={{ left: ex, top: ROW_HEAD_H + lane * LANE_H, width: boxW }}>
                  <span className={`block h-2.5 rounded-full ${e.partial ? 'opacity-70' : ''} ${sel ? 'ring-2 ring-amber-400 ring-offset-1' : ''}`}
                    style={{ width: w, background: color, borderStyle: e.partial ? 'dashed' : undefined }} aria-hidden="true" />
                  <span className={`mt-0.5 block max-w-full truncate whitespace-nowrap text-[12px] leading-tight ${sel ? 'font-bold text-amber-700 dark:text-amber-300' : 'text-slate-700 group-hover:text-brand-700 dark:text-slate-200'}`}>
                    {title}
                  </span>
                </button>
              )
            })}
            {placed.length === 0 && <p className="sticky left-0 mt-1 inline-block px-2 text-xs text-slate-500">表示する出来事はありません</p>}
          </section>
        ))}
      </div>
    </div>
  )
})
