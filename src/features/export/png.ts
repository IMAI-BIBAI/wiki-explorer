import type { Core } from 'cytoscape'
import { downloadBlob } from '../../utils/download'

// PNG の書き出し（要件 6.13・7.5）。
// 図の下に題名・出典・画像のクレジットを書き足した 1 枚の画像を作る（ブラウザ内で作り、外部へは送らない）。
// 外部画像の取り込みが制限されて図を画像にできない場合は、画像を使わない表示（カテゴリーの色）で書き出す。

export interface PngFooter {
  title: string
  /** 出典・注記（1 行ずつ。長い行は折り返す） */
  lines: string[]
  /** 画像のクレジット（相関図）。空なら書かない */
  credits?: string[]
}

export interface PngResult { blob: Blob; usedFallback: boolean }

const FONT = 'system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif'
/** 書き出す画像の幅の上限（大きすぎるとブラウザが画像を作れない） */
const MAX_WIDTH = 4000
const MAX_HEIGHT = 8000

const isSecurityError = (e: unknown) => (e as { name?: string })?.name === 'SecurityError'

/** 図の部分の画像（Cytoscape） */
async function cyBlob(cy: Core, bg: string): Promise<Blob> {
  return cy.png({ output: 'blob-promise', full: true, scale: 2, bg, maxWidth: MAX_WIDTH, maxHeight: MAX_HEIGHT })
}

/**
 * Cytoscape の図を PNG にする。外部画像のために失敗したら、画像を外した表示で作り直す。
 * `imageSelector` に当てはまるノードの画像を一時的に外す（終わったら元に戻す）。
 */
export async function cytoscapeImage(cy: Core, bg: string, imageSelector = 'node.has-image'): Promise<{ image: Blob; usedFallback: boolean }> {
  try {
    return { image: await cyBlob(cy, bg), usedFallback: false }
  } catch (e) {
    if (!isSecurityError(e)) throw e
  }
  const targets = cy.nodes(imageSelector)
  targets.style('background-image', 'none')
  try {
    return { image: await cyBlob(cy, bg), usedFallback: true }
  } finally {
    targets.removeStyle('background-image')
  }
}

/** 文字の幅を測りながら折り返す（日本語は空白で区切れないため 1 文字ずつ） */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  let line = ''
  for (const ch of [...text]) {
    if (line && measure(line + ch) > maxWidth) { out.push(line); line = ch.trimStart() } else line += ch
  }
  if (line) out.push(line)
  return out.length ? out : ['']
}

const loadImage = (blob: Blob) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(blob)
  const img = new Image()
  img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を作れませんでした')) }
  img.src = url
})

/** 図の画像の下に題名・出典・クレジットを書き足す */
export async function composeWithFooter(image: Blob | HTMLCanvasElement, footer: PngFooter, theme: 'light' | 'dark', fallbackNote?: string): Promise<Blob> {
  const src = image instanceof Blob ? await loadImage(image) : image
  // 文字の大きさは図の大きさに合わせる（小さなグラフでは 1 倍、大きな図では最大 3 倍）
  const scale = Math.min(3, Math.max(1, Math.round(src.width / 1000)))
  const width = Math.max(src.width, 800 * scale)
  const pad = 16 * scale
  const fg = theme === 'dark' ? '#e2e8f0' : '#0f172a'
  const sub = theme === 'dark' ? '#94a3b8' : '#475569'
  const bg = theme === 'dark' ? '#0b1220' : '#ffffff'

  const measureCanvas = document.createElement('canvas').getContext('2d')!
  const textWidth = width - pad * 2
  type Line = { text: string; size: number; color: string; bold?: boolean }
  const lines: Line[] = []
  const add = (text: string, size: number, color: string, bold = false) => {
    measureCanvas.font = `${bold ? 'bold ' : ''}${size * scale}px ${FONT}`
    for (const t of wrapText(text, textWidth, (s) => measureCanvas.measureText(s).width)) lines.push({ text: t, size, color, bold })
  }
  add(footer.title, 15, fg, true)
  if (fallbackNote) add(fallbackNote, 11, '#b45309')
  for (const l of footer.lines) add(l, 11, sub)
  if (footer.credits?.length) {
    add(`画像クレジット（${footer.credits.length} 件。ウィキメディア・コモンズより、縮小表示のみで改変していません）`, 11, fg, true)
    for (const c of footer.credits) add(c, 10, sub)
  }
  const lineHeight = (l: Line) => Math.round(l.size * scale * 1.5)
  const footerHeight = pad * 2 + lines.reduce((s, l) => s + lineHeight(l), 0)

  const canvas = document.createElement('canvas')
  canvas.width = width
  // 図の上に余白を取る
  const top = pad
  canvas.height = Math.min(top + src.height + footerHeight, MAX_HEIGHT * 2)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(src, Math.round((width - src.width) / 2), top)
  ctx.strokeStyle = theme === 'dark' ? '#1e293b' : '#e2e8f0'
  ctx.lineWidth = scale
  ctx.beginPath(); ctx.moveTo(0, top + src.height + 0.5); ctx.lineTo(width, top + src.height + 0.5); ctx.stroke()

  let y = top + src.height + pad
  ctx.textBaseline = 'top'
  for (const l of lines) {
    ctx.font = `${l.bold ? 'bold ' : ''}${l.size * scale}px ${FONT}`
    ctx.fillStyle = l.color
    ctx.fillText(l.text, pad, y)
    y += lineHeight(l)
  }
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'))
}

export const FALLBACK_NOTE = '※ 外部の画像を画像ファイルに含められなかったため、画像の代わりにカテゴリーの色で表示しています。'

/** Cytoscape の図を、出典付きの PNG として保存する */
export async function downloadCytoscapePng(cy: Core, fileName: string, footer: PngFooter, theme: 'light' | 'dark', opts: { imageSelector?: string; clearClasses?: string } = {}): Promise<PngResult> {
  const bg = theme === 'dark' ? '#0b1220' : '#ffffff'
  // 選択による強調・薄い表示を外した状態で画像にする（色の切り替えの動きが終わるまで少し待つ）
  const classes = opts.clearClasses ?? 'faded highlighted'
  const saved = classes.split(/\s+/).map((c) => ({ c, els: cy.elements(`.${c}`) }))
  saved.forEach(({ c, els }) => els.removeClass(c))
  let result: { image: Blob; usedFallback: boolean }
  try {
    if (saved.some(({ els }) => els.nonempty())) await new Promise((r) => setTimeout(r, 250))
    result = await cytoscapeImage(cy, bg, opts.imageSelector)
  } finally {
    saved.forEach(({ c, els }) => els.filter((el) => el.inside()).addClass(c))
  }
  const { image, usedFallback } = result
  const blob = await composeWithFooter(image, footer, theme, usedFallback ? FALLBACK_NOTE : undefined)
  downloadBlob(fileName, blob)
  return { blob, usedFallback }
}

/** グラフ（Chart.js の canvas）を、背景と出典を付けた PNG として保存する */
export async function downloadCanvasPng(source: HTMLCanvasElement, fileName: string, footer: PngFooter, theme: 'light' | 'dark'): Promise<void> {
  // Chart.js の canvas は背景が透明なので、背景色を敷いた canvas に写す
  const c = document.createElement('canvas')
  c.width = source.width
  c.height = source.height
  const ctx = c.getContext('2d')!
  ctx.fillStyle = theme === 'dark' ? '#0b1220' : '#ffffff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(source, 0, 0)
  downloadBlob(fileName, await composeWithFooter(c, footer, theme))
}
