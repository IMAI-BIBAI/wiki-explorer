import { describe, expect, it, vi } from 'vitest'
import { ApiError, ConcurrencyLimiter, fetchJson, HostThrottle, mediaWikiUrl, parseRetryAfter, requestHeaders } from '../../src/services/http/httpClient'
import { parseMediaWiki } from '../../src/services/mediawiki'
import { z } from 'zod'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

describe('fetchJson', () => {
  it('成功時は JSON を返し、ウィキメディアへの通信にだけ Api-User-Agent を付ける', async () => {
    const f = vi.fn(async () => json({ ok: 1 }))
    await expect(fetchJson('https://ja.wikipedia.org/w/api.php', { fetchImpl: f })).resolves.toEqual({ ok: 1 })
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect((init.headers as Record<string, string>)['Api-User-Agent']).toMatch(/WikiExplorer/)
    // 他のサイトには独自ヘッダーを送らない（CORS の事前確認を招くため）
    await fetchJson('https://api.worldbank.org/v2/x', { fetchImpl: f })
    const init2 = (f.mock.calls[1] as unknown as [string, RequestInit])[1]
    expect((init2.headers as Record<string, string>)['Api-User-Agent']).toBeUndefined()
  })

  it('宛先のヘッダーの判定（偽のドメインには付けない）', () => {
    expect(requestHeaders('https://query.wikidata.org/sparql')['Api-User-Agent']).toBeDefined()
    expect(requestHeaders('https://commons.wikimedia.org/w/api.php')['Api-User-Agent']).toBeDefined()
    expect(requestHeaders('https://wikipedia.org.evil.test/')['Api-User-Agent']).toBeUndefined()
    expect(requestHeaders('https://openlibrary.org/search.json', { Accept: 'x' })).toEqual({ Accept: 'x' })
  })

  it('宛先ごとの最小間隔（Open Library は 1 秒に 1 回）', () => {
    let now = 10_000
    const t = new HostThrottle({ 'openlibrary.org': 1000 }, () => now)
    expect(t.reserve('openlibrary.org')).toBe(0)
    expect(t.reserve('openlibrary.org')).toBe(1000)
    expect(t.reserve('openlibrary.org')).toBe(2000)
    now = 13_500
    expect(t.reserve('openlibrary.org')).toBe(0)
    expect(t.reserve('api.worldbank.org')).toBe(0)
  })

  it('429 は Retry-After に従って 1 回だけ再試行する', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json({}, 429, { 'Retry-After': '0' }))
      .mockResolvedValueOnce(json({ ok: 2 }))
    await expect(fetchJson('https://x.test/', { fetchImpl: f })).resolves.toEqual({ ok: 2 })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('429 が続けば rate-limit エラー', async () => {
    const f = vi.fn(async () => json({}, 429, { 'Retry-After': '0' }))
    await expect(fetchJson('https://x.test/', { fetchImpl: f })).rejects.toMatchObject({ kind: 'rate-limit' })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('Retry-After が長すぎる場合は待たずにエラー', async () => {
    const f = vi.fn(async () => json({}, 429, { 'Retry-After': '3600' }))
    await expect(fetchJson('https://x.test/', { fetchImpl: f })).rejects.toMatchObject({ kind: 'rate-limit' })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('ネットワークエラーは 1 回再試行してから network エラー', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(fetchJson('https://x.test/', { fetchImpl: f })).rejects.toMatchObject({ kind: 'network' })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('404 は再試行せず http エラー', async () => {
    const f = vi.fn(async () => json({}, 404))
    await expect(fetchJson('https://x.test/', { fetchImpl: f })).rejects.toMatchObject({ kind: 'http', status: 404 })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('JSON でない応答は invalid-response', async () => {
    const f = vi.fn(async () => new Response('<html>', { status: 200 }))
    await expect(fetchJson('https://x.test/', { fetchImpl: f })).rejects.toMatchObject({ kind: 'invalid-response' })
  })
})

describe('ConcurrencyLimiter', () => {
  it('同時実行数を超えない', async () => {
    const lim = new ConcurrencyLimiter(2)
    let active = 0, peak = 0
    const task = () => lim.run(async () => {
      active++; peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
    })
    await Promise.all(Array.from({ length: 6 }, task))
    expect(peak).toBe(2)
  })
})

describe('補助関数', () => {
  it('parseRetryAfter', () => {
    expect(parseRetryAfter('5')).toBe(5000)
    expect(parseRetryAfter(null)).toBeUndefined()
    expect(parseRetryAfter('Wed, 21 Oct 2015 07:28:00 GMT', Date.parse('Wed, 21 Oct 2015 07:27:50 GMT'))).toBe(10000)
  })
  it('mediaWikiUrl は origin=* と format=json を付ける', () => {
    const u = new URL(mediaWikiUrl('https://ja.wikipedia.org/w/api.php', { action: 'query', titles: '富士山', x: undefined }))
    expect(u.searchParams.get('origin')).toBe('*')
    expect(u.searchParams.get('format')).toBe('json')
    expect(u.searchParams.get('titles')).toBe('富士山')
    expect(u.searchParams.has('x')).toBe(false)
  })
  it('MediaWiki の {error} 応答を検出する', () => {
    expect(() => parseMediaWiki(z.object({}), { error: { code: 'maxlag', info: 'lag' } })).toThrow(ApiError)
    expect(() => parseMediaWiki(z.object({ a: z.number() }), { a: 'x' })).toThrow(/形式/)
  })
})
