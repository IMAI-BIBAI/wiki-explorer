import { test, type Browser } from '@playwright/test'

// デザイン確認用のスクリーンショット（第7段階 7-3）。DESIGN_DIR を指定したときだけ実行する。
// 同じブラウザ環境でテーマだけを切り替えるので、取得データは一時保存（IndexedDB）から再利用され、通信は増えない。

const shots: Array<[string, string, string]> = [
  ['home', './#/', 'main h1'],
  ['search', './#/search?q=%E5%AF%8C%E5%A3%AB%E5%B1%B1&lang=ja', 'main ul li'],
  ['entity', './#/wiki/ja/%E5%AF%8C%E5%A3%AB%E5%B1%B1', 'main h1'],
  ['graph', './#/graph/ja/%E5%AF%8C%E5%A3%AB%E5%B1%B1', 'canvas'],
  ['compare', './#/compare?items=Q17,Q183', 'table'],
  ['favorites', './#/favorites', 'main h1'],
]

async function capture(browser: Browser, device: 'pc' | 'sp') {
  const ctx = await browser.newContext(device === 'pc'
    ? { viewport: { width: 1440, height: 900 }, locale: 'ja-JP' }
    : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ja-JP' })
  if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY) {
    await ctx.route(/^https:\/\/(([a-z0-9-]+\.)?(wikipedia|wikidata|wikimedia|openlibrary|openalex)\.org|api\.worldbank\.org)\//, async (route) => {
      try { await route.fulfill({ response: await route.fetch({ timeout: 65_000 }) }) } catch { await route.abort().catch(() => {}) }
    })
  }
  const page = await ctx.newPage()
  await page.goto('./#/')
  await page.evaluate(() => localStorage.setItem('we:favorites', JSON.stringify([
    { key: 'ja:富士山', lang: 'ja', title: '富士山', qid: 'Q39231', description: '日本の山', category: 'nature', addedAt: '2026-12-13T00:00:00.000Z', memo: '見本のメモ（スクリーンショット用）' },
  ])))
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((t) => localStorage.setItem('we:settings', JSON.stringify({ theme: t, searchLang: 'ja', historyEnabled: true })), theme)
    for (const [name, url, sel] of shots) {
      await page.goto(url)
      await page.reload()
      await page.locator(sel).first().waitFor({ timeout: 60_000 }).catch(() => {})
      await page.waitForTimeout(name === 'graph' ? 5000 : 2500)
      await page.screenshot({ path: `${process.env.DESIGN_DIR}/${name}-${device}-${theme}.png`, fullPage: name !== 'graph' })
    }
  }
  await ctx.close()
}

test('デザイン確認用のスクリーンショット', async ({ browser }) => {
  test.skip(!process.env.DESIGN_DIR, 'デザイン確認用。DESIGN_DIR を指定したときだけ実行する')
  test.setTimeout(600_000)
  await capture(browser, 'pc')
  await capture(browser, 'sp')
})
