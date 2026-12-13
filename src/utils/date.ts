import type { WikiTime } from '../types/models'

const JULIAN = 'http://www.wikidata.org/entity/Q1985786'

/**
 * Wikidata の時刻値を精度付きで解釈する。精度より細かい部分（月・日）は保持しない。
 * 例: { time: "+1879-03-14T00:00:00Z", precision: 11, calendarmodel: "...Q1985727" }
 * 負の年は紀元前を表す（-0551 = 紀元前551年）。
 */
export function parseWikiTime(v: unknown): WikiTime | undefined {
  if (!v || typeof v !== 'object') return undefined
  const { time, precision, calendarmodel } = v as { time?: unknown; precision?: unknown; calendarmodel?: unknown }
  if (typeof time !== 'string' || typeof precision !== 'number') return undefined
  const m = time.match(/^([+-])(\d+)-(\d{2})-(\d{2})T/)
  if (!m) return undefined
  const year = Number(m[2]) * (m[1] === '-' ? -1 : 1)
  const month = Number(m[3])
  const day = Number(m[4])
  const julian = calendarmodel === JULIAN
  // ユリウス暦で日まで分かる値は、暦の換算（計算で一意に決まる）でグレゴリオ暦にする
  if (julian && precision >= 11 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
    const g = julianToGregorian(year, month, day)
    return { ...g, precision, calendar: 'gregorian', julianOriginal: { year, month, day } }
  }
  return {
    year,
    month: precision >= 10 && month > 0 ? month : undefined,
    day: precision >= 11 && day > 0 ? day : undefined,
    precision,
    calendar: julian ? 'julian' : 'gregorian',
  }
}

/**
 * ユリウス暦の日付をグレゴリオ暦（先発グレゴリオ暦）の日付に換算する。年はウィキデータの形式（紀元前1年 = -1）。
 * ユリウス通日を経由する標準的な計算方法。
 */
export function julianToGregorian(year: number, month: number, day: number): { year: number; month: number; day: number } {
  const astro = year < 0 ? year + 1 : year
  const a = Math.floor((14 - month) / 12)
  const y = astro + 4800 - a
  const mm = month + 12 * a - 3
  const jdn = day + Math.floor((153 * mm + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083
  // ユリウス通日 → グレゴリオ暦
  const A = jdn + 32044
  const b = Math.floor((4 * A + 3) / 146097)
  const c = A - Math.floor((146097 * b) / 4)
  const d = Math.floor((4 * c + 3) / 1461)
  const e = c - Math.floor((1461 * d) / 4)
  const m2 = Math.floor((5 * e + 2) / 153)
  const gDay = e - Math.floor((153 * m2 + 2) / 5) + 1
  const gMonth = m2 + 3 - 12 * Math.floor(m2 / 10)
  const gAstro = 100 * b + d - 4800 + Math.floor(m2 / 10)
  return { year: gAstro <= 0 ? gAstro - 1 : gAstro, month: gMonth, day: gDay }
}

/** 精度に応じた日本語表記。推測による補完は行わない */
export function formatWikiTime(t: WikiTime): string {
  const bce = t.year < 0
  const y = Math.abs(t.year)
  const prefix = bce ? '紀元前' : ''
  let s: string
  if (t.precision >= 11 && t.month && t.day) s = `${prefix}${y}年${t.month}月${t.day}日`
  else if (t.precision >= 10 && t.month) s = `${prefix}${y}年${t.month}月`
  else if (t.precision === 9) s = `${prefix}${y}年`
  else if (t.precision === 8) s = `${prefix}${Math.floor(y / 10) * 10}年代`
  else if (t.precision === 7) s = `${prefix}${Math.floor((y - 1) / 100) + 1}世紀`
  else if (t.precision === 6) s = `${prefix}${Math.floor((y - 1) / 1000) + 1}千年紀`
  else if (t.precision > 9) s = `${prefix}${y}年` // 月日が欠けている場合は年だけ表示
  else s = `${prefix}約${y}年` // それより粗い精度
  // 年・年代などの精度では暦の違い（10日あまり）は表記に現れないので注記しない。
  // 月までの精度のユリウス暦の値は、換算すると月が変わる場合があり一意に決まらないため注記する
  return t.calendar === 'julian' && t.precision === 10 ? `${s}（ユリウス暦）` : s
}

/** 取得日時の表示 */
export function formatFetchedAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '不明'
  return d.toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** WikiTime を比較用の数値にする（新しいほど大きい） */
export const wikiTimeSortKey = (t: WikiTime) => t.year * 10000 + (t.month ?? 0) * 100 + (t.day ?? 0)
