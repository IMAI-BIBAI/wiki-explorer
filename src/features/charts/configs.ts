import type { ChartConfiguration, TooltipItem } from 'chart.js'
import { CHART_PALETTE, type ChartTheme } from '../../config/chartPalette'

// Chart.js の設定を作る（dataviz の書式: 細い棒・角丸 4px・線 2px・点 8px 以上・控えめな目盛り線）。
// 色は対象ごとに固定（呼び出し側が渡す）。値の文字色は文字用の色を使い、系列の色にしない。

const nf = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 })
const compact = new Intl.NumberFormat('ja-JP', { notation: 'compact', maximumFractionDigits: 1 })

/** 数値と単位の表記（例: 1,234,567 人、377,975.24 km²） */
export function formatAmount(v: number, unit: string): string {
  return unit ? `${nf.format(v)} ${unit}` : nf.format(v)
}

function axisColors(theme: ChartTheme) {
  const p = CHART_PALETTE[theme]
  return {
    ticks: { color: p.inkSecondary },
    grid: { color: p.grid },
    border: { color: p.axis },
  }
}

function tooltip(theme: ChartTheme) {
  const p = CHART_PALETTE[theme]
  return {
    backgroundColor: theme === 'dark' ? '#0b1224' : '#ffffff',
    titleColor: p.ink,
    bodyColor: p.ink,
    borderColor: theme === 'dark' ? 'rgba(255,255,255,0.15)' : 'rgba(11,11,11,0.12)',
    borderWidth: 1,
    padding: 10,
    boxPadding: 4,
  }
}

export interface BarDatum {
  label: string
  value: number
  color: string
  /** ツールチップに添える文（基準年など） */
  note?: string
}

/** 棒グラフ（対象ごとに 1 本。horizontal はランキング用の横棒） */
export function barConfig(data: BarDatum[], unit: string, theme: ChartTheme, horizontal = false): ChartConfiguration<'bar'> {
  const ax = axisColors(theme)
  const valueAxis = {
    ...ax,
    beginAtZero: true,
    ticks: { ...ax.ticks, callback: (v: string | number) => compact.format(Number(v)) },
    // 縦軸の題名は 90° 回転して読みにくい（「人」が「く」に見える）ので、横棒のときだけ表示する。
    // 縦棒の単位はグラフ上の説明文に出している。
    title: { display: horizontal && !!unit, text: unit, color: CHART_PALETTE[theme].inkSecondary },
  }
  const categoryAxis = { ...ax, grid: { display: false }, ticks: { ...ax.ticks, autoSkip: false } }
  return {
    type: 'bar',
    data: {
      labels: data.map((d) => d.label),
      datasets: [{
        data: data.map((d) => d.value),
        backgroundColor: data.map((d) => d.color),
        borderRadius: 4,
        borderSkipped: 'start',
        maxBarThickness: horizontal ? 22 : 56,
      }],
    },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltip(theme),
          callbacks: {
            label: (c: TooltipItem<'bar'>) => {
              const d = data[c.dataIndex]
              return d.note ? [formatAmount(d.value, unit), d.note] : formatAmount(d.value, unit)
            },
          },
        },
      },
      scales: horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis },
    },
  }
}

export interface LineSeries {
  label: string
  color: string
  points: Array<{ x: number; y: number }>
}

/**
 * 折れ線グラフ（時系列の推移、横軸は年）。
 * 値が登録されていない年をはさむ区間は破線にし、間の年の値を推測していないことを示す。
 */
export function lineConfig(series: LineSeries[], unit: string, theme: ChartTheme): ChartConfiguration<'line'> {
  const ax = axisColors(theme)
  const surface = CHART_PALETTE[theme].surface
  return {
    type: 'line',
    data: {
      datasets: series.map((s) => ({
        label: s.label,
        data: s.points,
        borderColor: s.color,
        backgroundColor: s.color,
        borderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBorderColor: surface,
        pointBorderWidth: 2,
        tension: 0,
        segment: {
          borderDash: (ctx: { p0: { parsed: { x: number | null } }; p1: { parsed: { x: number | null } } }) =>
            ((ctx.p1.parsed.x ?? 0) - (ctx.p0.parsed.x ?? 0) > 1 ? [6, 4] : undefined),
        },
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: {
        legend: { display: series.length >= 2, position: 'top', labels: { color: CHART_PALETTE[theme].ink, usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          ...tooltip(theme),
          callbacks: {
            title: (items: TooltipItem<'line'>[]) => (items[0] ? `${items[0].parsed.x}年` : ''),
            label: (c: TooltipItem<'line'>) => `${c.dataset.label}：${formatAmount(c.parsed.y ?? 0, unit)}`,
          },
        },
      },
      scales: {
        x: { ...ax, type: 'linear', ticks: { ...ax.ticks, precision: 0, callback: (v: string | number) => `${v}年` } },
        y: { ...ax, ticks: { ...ax.ticks, callback: (v: string | number) => compact.format(Number(v)) } },
      },
    },
  }
}

/** 円グラフ（選んだ対象の合計に占める割合）。区切りは面の色 2px */
export function pieConfig(data: BarDatum[], unit: string, theme: ChartTheme): ChartConfiguration<'pie'> {
  const total = data.reduce((s, d) => s + d.value, 0)
  return {
    type: 'pie',
    data: {
      labels: data.map((d) => d.label),
      datasets: [{ data: data.map((d) => d.value), backgroundColor: data.map((d) => d.color), borderColor: CHART_PALETTE[theme].surface, borderWidth: 2 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { position: 'right', labels: { color: CHART_PALETTE[theme].ink, usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          ...tooltip(theme),
          callbacks: {
            label: (c: TooltipItem<'pie'>) => {
              const d = data[c.dataIndex]
              const pct = total > 0 ? ((d.value / total) * 100).toFixed(1) : '0'
              return [`${formatAmount(d.value, unit)}（${pct}%）`, ...(d.note ? [d.note] : [])]
            },
          },
        },
      },
    },
  }
}
