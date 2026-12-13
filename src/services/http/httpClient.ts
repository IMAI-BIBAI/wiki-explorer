import { API_CONFIG } from '../../config/apiConfig'

export type ApiErrorKind = 'network' | 'timeout' | 'rate-limit' | 'http' | 'invalid-response' | 'offline'

/** 画面側でメッセージを出し分けるためのエラー */
export class ApiError extends Error {
  constructor(
    public readonly kind: ApiErrorKind,
    message: string,
    public readonly status?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** 同時実行数を制限する簡易キュー */
export class ConcurrencyLimiter {
  private active = 0
  private readonly waiting: Array<() => void> = []

  constructor(private readonly max: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) {
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    }
    this.active++
    try {
      return await task()
    } finally {
      this.active--
      this.waiting.shift()?.()
    }
  }
}

/** 宛先ごとに、前の通信の開始から決まった時間をあけて通信させる（提供元の利用条件を守るため） */
export class HostThrottle {
  private readonly next = new Map<string, number>()
  constructor(private readonly intervals: Record<string, number>, private readonly now = () => Date.now()) {}

  /** 通信してよい時刻まで待つ時間（ミリ秒）を予約して返す */
  reserve(host: string): number {
    const interval = this.intervals[host]
    if (!interval) return 0
    const t = this.now()
    const at = Math.max(t, this.next.get(host) ?? 0)
    this.next.set(host, at + interval)
    return at - t
  }
}

const hostThrottle = new HostThrottle(API_CONFIG.hostMinIntervalMs)

/** ウィキメディアへの通信にだけ識別用ヘッダーを付ける */
export function requestHeaders(url: string, extra?: Record<string, string>): Record<string, string> {
  let host = ''
  try { host = new URL(url).hostname } catch { /* 相対 URL などはそのまま */ }
  return API_CONFIG.wikimediaHosts.test(host) ? { 'Api-User-Agent': API_CONFIG.apiUserAgent, ...extra } : { ...extra }
}

const apiLimiter = new ConcurrencyLimiter(API_CONFIG.maxConcurrent)
const sparqlLimiter = new ConcurrencyLimiter(API_CONFIG.maxConcurrentSparql)

/** Retry-After（秒または HTTP 日付）をミリ秒に変換する。解釈できなければ undefined */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined
  const sec = Number(value)
  if (Number.isFinite(sec)) return Math.max(0, sec * 1000)
  const date = Date.parse(value)
  if (Number.isFinite(date)) return Math.max(0, date - now)
  return undefined
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(signal.reason)
    })
  })

export interface FetchJsonOptions {
  /** 'sparql' は同時通信 1 件のキューを使う */
  kind?: 'api' | 'sparql'
  timeoutMs?: number
  retries?: number
  signal?: AbortSignal
  headers?: Record<string, string>
  /** テスト用 */
  fetchImpl?: typeof fetch
}

/**
 * JSON を取得する共通関数。
 * - タイムアウト、同時通信数の制限
 * - ネットワークエラー・5xx は 1 回だけ再試行
 * - 429/503 は Retry-After に従って 1 回だけ再試行（長すぎる指示ならあきらめる）
 */
export async function fetchJson<T = unknown>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const limiter = opts.kind === 'sparql' ? sparqlLimiter : apiLimiter
  const timeoutMs = opts.timeoutMs ?? (opts.kind === 'sparql' ? API_CONFIG.sparqlTimeoutMs : API_CONFIG.timeoutMs)
  const retries = opts.retries ?? API_CONFIG.retries
  const doFetch = opts.fetchImpl ?? fetch

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError('offline', 'インターネットに接続されていません')
  }

  let attempt = 0
  for (;;) {
    let host = ''
    try { host = new URL(url).hostname } catch { /* そのまま */ }
    const wait = hostThrottle.reserve(host)
    if (wait > 0) await sleep(wait, opts.signal)
    const res = await limiter.run(async () => {
      const timeout = AbortSignal.timeout(timeoutMs)
      const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
      try {
        return await doFetch(url, { signal, headers: requestHeaders(url, opts.headers) })
      } catch (e) {
        if (opts.signal?.aborted) throw e
        if (timeout.aborted) return new ApiError('timeout', '通信がタイムアウトしました')
        return new ApiError('network', '通信に失敗しました')
      }
    })

    if (res instanceof ApiError) {
      if (attempt < retries) { attempt++; await sleep(800, opts.signal); continue }
      throw res
    }

    if (res.status === 429 || res.status === 503) {
      const wait = parseRetryAfter(res.headers.get('Retry-After')) ?? 2000
      if (attempt < retries && wait <= API_CONFIG.maxRetryAfterMs) {
        attempt++
        await sleep(wait, opts.signal)
        continue
      }
      throw new ApiError('rate-limit', '提供元の利用制限に達しました。しばらく待ってから再度お試しください', res.status)
    }

    if (res.status >= 500 && attempt < retries) {
      attempt++
      await sleep(800, opts.signal)
      continue
    }

    if (!res.ok) throw new ApiError('http', `データの取得に失敗しました（HTTP ${res.status}）`, res.status)

    try {
      return (await res.json()) as T
    } catch {
      throw new ApiError('invalid-response', '取得したデータの形式が正しくありません')
    }
  }
}

/** URL を組み立てる。MediaWiki Action API には匿名 CORS 用の origin=* と format=json を付ける */
export function mediaWikiUrl(endpoint: string, params: Record<string, string | number | undefined>): string {
  const u = new URL(endpoint)
  const all = { format: 'json', formatversion: '2', origin: '*', ...params }
  for (const [k, v] of Object.entries(all)) {
    if (v !== undefined) u.searchParams.set(k, String(v))
  }
  return u.toString()
}
