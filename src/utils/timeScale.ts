import type { WikiTime } from '../types/models'

// 年表の横軸の計算。
// 横軸は「天文学的年」（紀元前1年 = 0、紀元前2年 = -1）の小数で表し、紀元前と紀元後を連続して並べる。
// ウィキデータの年（紀元前1年 = -1）とは 1 ずれるので、必ず astroYear() を通して変換する。

/** ウィキデータの年 → 天文学的年 */
export const astroYear = (year: number): number => (year < 0 ? year + 1 : year)

/** 天文学的年（整数）→ 表示用の年 */
export function formatAxisYear(astro: number): string {
  return astro <= 0 ? `紀元前${1 - astro}年` : `${astro}年`
}

/** 年表の入力欄の年（紀元前はマイナス、0 は使わない）→ 天文学的年 */
export const inputYearToAstro = (y: number): number => astroYear(y)

/** 天文学的年 → 入力欄の年（紀元前はマイナス） */
export const astroToInputYear = (a: number): number => (a <= 0 ? a - 1 : a)

/**
 * 時刻値が表す期間を横軸の範囲 [始まり, 終わり) で返す。
 * 精度より細かい部分は推測しない: 年までの値はその1年全体、年代・世紀はその幅全体を範囲にする。
 * 日までのユリウス暦の値は parseWikiTime でグレゴリオ暦に換算済み。月・年までの値は換算できないのでそのまま置く。
 * 千年紀より粗い精度は、その年の点（幅0）として扱う。
 */
export function timeSpan(t: WikiTime): [number, number] {
  const a = astroYear(t.year)
  const abs = Math.abs(t.year)
  const bce = t.year < 0
  if (t.precision >= 11 && t.month && t.day) {
    const s = a + (t.month - 1) / 12 + (Math.min(t.day, 31) - 1) / (12 * 31)
    return [s, s + 1 / (12 * 31)]
  }
  if (t.precision >= 10 && t.month) return [a + (t.month - 1) / 12, a + t.month / 12]
  if (t.precision >= 9) return [a, a + 1]
  // 年代・世紀・千年紀（formatWikiTime の表記と同じ区切り）
  const block = (size: number, index: number): [number, number] => {
    // index 番目の区切り（例: 世紀なら第 index 世紀）。紀元後は (index-1)*size+1 年〜index*size 年
    if (!bce) return [(index - 1) * size + 1, index * size + 1]
    // 紀元前は index*size 年 〜 (index-1)*size+1 年（天文学的年に直す）
    return [astroYear(-(index * size)), astroYear(-((index - 1) * size + 1)) + 1]
  }
  if (t.precision === 8) {
    const d = Math.floor(abs / 10) * 10
    return bce ? [astroYear(-(d + 9)), astroYear(-d) + 1] : [d, d + 10]
  }
  if (t.precision === 7) return block(100, Math.floor((abs - 1) / 100) + 1)
  if (t.precision === 6) return block(1000, Math.floor((abs - 1) / 1000) + 1)
  return [a, a]
}

/** 目盛りの間隔の候補（年） */
const TICK_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000]

/** 1 年あたりの幅（px）から、目盛りの間隔を選ぶ（目盛りどうしが minGap px 以上離れるように） */
export function tickStep(pxPerYear: number, minGap = 80): number {
  return TICK_STEPS.find((s) => s * pxPerYear >= minGap) ?? TICK_STEPS[TICK_STEPS.length - 1]
}

/**
 * 範囲 [from, to] の目盛り（天文学的年）。
 * 紀元後は step の倍数の年、紀元前は「紀元前 step の倍数年」に置く（0 年は存在しないため）。
 */
export function ticks(from: number, to: number, step: number): number[] {
  const out: number[] = []
  // 紀元後: step, 2step, ...
  for (let y = Math.max(step, Math.ceil(from / step) * step); y <= to; y += step) out.push(y)
  // 紀元前: 紀元前 step 年 = 天文学的年 1-step
  for (let k = Math.max(1, Math.ceil((1 - to) / step)); 1 - k * step >= from; k++) out.push(1 - k * step)
  return out.sort((a, b) => a - b)
}

/** 一般的な精度の説明 */
export function precisionLabel(t: WikiTime): string {
  if (t.precision >= 11) return '日'
  if (t.precision === 10) return '月'
  if (t.precision === 9) return '年'
  if (t.precision === 8) return '10年単位'
  if (t.precision === 7) return '世紀'
  if (t.precision === 6) return '千年紀'
  return 'それより粗い（おおよその年）'
}
