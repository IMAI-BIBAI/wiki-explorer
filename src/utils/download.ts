// ブラウザ内でファイルを作って保存させる（サーバーには送らない）。

/** ファイル名に使えない文字を置き換える */
export function safeFileName(name: string, fallback = 'wiki-explorer'): string {
  const s = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80)
  return s || fallback
}

export function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadJson(fileName: string, data: unknown) {
  downloadBlob(fileName, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
}

/** 日付を「YYYYMMDD」にする（ファイル名用） */
export const dateStamp = (d = new Date()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`

/** 読み込むファイルの大きさの上限（形式の検証の前に、極端に大きいファイルを断る） */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024

export async function readTextFile(file: File): Promise<string> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error(`ファイルが大きすぎます（${Math.round(MAX_IMPORT_BYTES / 1024 / 1024)}MB まで）`)
  return file.text()
}
