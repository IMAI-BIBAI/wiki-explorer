// グラフの色（dataviz の参照パレット。色覚の違いを考慮した順番で、validate_palette.js で検証済み）。
// - 比較は最大 5 件なので先頭 5 色を使う（ライト・ダークとも全項目合格）
// - ライトモードでは 4 色が背景とのコントラスト 3:1 未満のため、対象名を直接表示し、表でも見られるようにする
// - 色は対象（選んだ順番）に固定し、並べ替え・絞り込みで塗り直さない

export const CHART_PALETTE = {
  light: {
    series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'],
    surface: '#ffffff',
    ink: '#191919',
    inkSecondary: '#666666',
    grid: '#e7e7e7',
    axis: '#c2c2c2',
  },
  // ダークモードの面（パネル）の色 #111a30 に対して検証
  dark: {
    series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'],
    surface: '#111a30',
    ink: '#efefef',
    inkSecondary: '#9c9c9c',
    grid: '#26324d',
    axis: '#3b4866',
  },
} as const

export type ChartTheme = keyof typeof CHART_PALETTE

export const seriesColor = (theme: ChartTheme, index: number) => CHART_PALETTE[theme].series[index % CHART_PALETTE[theme].series.length]
