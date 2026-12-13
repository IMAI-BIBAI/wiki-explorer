import { test } from '@playwright/test'

// 7-3 の計画用の一時的な調査（コミットしない）。360px 幅での横はみ出し・小さな文字・小さな操作部品、表示時間を測る。

test.beforeEach(async ({ context }) => {
  if (!process.env.HTTPS_PROXY && !process.env.HTTP_PROXY) return
  await context.route(/^https:\/\/(([a-z0-9-]+\.)?(wikipedia|wikidata|wikimedia|openlibrary|openalex)\.org|api\.worldbank\.org)\//, async (route) => {
    try { await route.fulfill({ response: await route.fetch({ timeout: 65_000 }) }) } catch { await route.abort().catch(() => {}) }
  })
})

const pages: Array<[string, string, string]> = [
  ['home', './#/', 'main h1, main h2'],
  ['search', './#/search?q=%E7%B9%94%E7%94%B0%E4%BF%A1%E9%95%B7&lang=ja', 'main ul li'],
  ['entity', './#/wiki/ja/%E7%B9%94%E7%94%B0%E4%BF%A1%E9%95%B7', 'main h1'],
  ['graph', './#/graph/ja/%E7%B9%94%E7%94%B0%E4%BF%A1%E9%95%B7', 'canvas'],
  ['timeline', './#/timeline/ja/%E5%BE%B3%E5%B7%9D%E5%AE%B6%E5%BA%B7', 'main h1'],
  ['map', './#/map/ja/%E8%91%9B%E9%A3%BE%E5%8C%97%E6%96%8E', '.leaflet-container'],
  ['compare', './#/compare?items=Q17,Q183', 'table'],
  ['ranking', './#/ranking?t=jp-pref-population', 'table'],
  ['query', './#/query', 'main h1'],
  ['sources', './#/sources?q=%E5%A4%8F%E7%9B%AE%E6%BC%B1%E7%9F%B3&lang=ja', 'main h1'],
  ['knowledge-maps', './#/knowledge-maps', 'main h1'],
  ['favorites', './#/favorites', 'main h1'],
  ['settings', './#/settings', 'main h1'],
  ['about', './#/about', 'main h1'],
]

test('360px 幅の調査', async ({ browser }) => {
  test.skip(!process.env.AUDIT_DIR, '調査用。AUDIT_DIR を指定したときだけ実行する')
  test.setTimeout(600_000)
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ja-JP' })
  if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY) {
    await ctx.route(/^https:\/\/(([a-z0-9-]+\.)?(wikipedia|wikidata|wikimedia|openlibrary|openalex)\.org|api\.worldbank\.org)\//, async (route) => {
      try { await route.fulfill({ response: await route.fetch({ timeout: 65_000 }) }) } catch { await route.abort().catch(() => {}) }
    })
  }
  const page = await ctx.newPage()
  for (const [name, url, sel] of pages) {
    const t0 = Date.now()
    await page.goto(url)
    await page.locator(sel).first().waitFor({ timeout: 60_000 }).catch(() => {})
    const ms = Date.now() - t0
    await page.waitForTimeout(2500)
    const r = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth
      const over = document.documentElement.scrollWidth - vw
      const offenders: string[] = []
      const small: string[] = []
      const tiny: string[] = []
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) continue
        const st = getComputedStyle(el)
        if (st.visibility === 'hidden') continue
        // 横スクロールの枠の中は除く
        let p = el.parentElement, inScroller = false
        while (p) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { inScroller = true; break } p = p.parentElement }
        if (!inScroller && rect.right > vw + 1 && offenders.length < 5) offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} right=${Math.round(rect.right)}`)
        const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim().length > 1)
        if (hasText && parseFloat(st.fontSize) < 11 && small.length < 6) small.push(`${parseFloat(st.fontSize)}px「${el.textContent!.trim().slice(0, 16)}」`)
        if ((el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'SELECT') && (rect.height < 32 || rect.width < 32) && tiny.length < 6) tiny.push(`${el.tagName.toLowerCase()} ${Math.round(rect.width)}x${Math.round(rect.height)}「${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 14)}」`)
      }
      const counts = { smallTotal: 0, tinyTotal: 0 }
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const rect = el.getBoundingClientRect(); if (!rect.width) continue
        const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim().length > 1)
        if (hasText && parseFloat(getComputedStyle(el).fontSize) < 11) counts.smallTotal++
        if ((el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'SELECT') && (rect.height < 32 || rect.width < 32)) counts.tinyTotal++
      }
      return { over, offenders, small, tiny, ...counts }
    })
    await page.screenshot({ path: `${process.env.AUDIT_DIR}/${name}-360.png`, fullPage: false })
    console.log(JSON.stringify({ name, loadMs: ms, ...r }))
  }
  await ctx.close()
})
