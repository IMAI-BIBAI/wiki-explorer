/**
 * HTML を含む可能性がある外部テキスト（Commons の作者名など）からタグを除去してプレーンテキストにする。
 * DOMParser で解析したドキュメントはスクリプトを実行せず、画面には textContent だけを渡す。
 */
export function stripHtml(html: string | undefined): string | undefined {
  if (!html) return undefined
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const text = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
  return text || undefined
}

/** 外部リンクとして開いてよい URL か（http/https のみ） */
export function safeExternalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url.startsWith('//') ? `https:${url}` : url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}
