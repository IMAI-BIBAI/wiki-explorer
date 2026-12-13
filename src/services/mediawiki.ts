import type { z } from 'zod'
import { ApiError } from './http/httpClient'

/**
 * MediaWiki Action API は失敗時も HTTP 200 で {error: {...}} を返すため、それを検出してから検証する。
 */
export function parseMediaWiki<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  if (data && typeof data === 'object' && 'error' in data) {
    const err = (data as { error?: { code?: string; info?: string } }).error
    if (err?.code === 'maxlag' || err?.code === 'ratelimited') {
      throw new ApiError('rate-limit', '提供元が混雑しています。しばらく待ってから再度お試しください')
    }
    throw new ApiError('http', `APIエラー: ${err?.info ?? err?.code ?? '不明'}`)
  }
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new ApiError('invalid-response', '取得したデータの形式が想定と異なります')
  return parsed.data
}

/** 配列を n 件ずつに分ける（API の一括取得上限 50 件に合わせるため） */
export function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}
