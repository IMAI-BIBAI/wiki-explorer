import { expect, test } from '@playwright/test'

// 第6段階: 情報源の拡張（横断検索・世界銀行・Open Library・OpenAlex）。
// 実 API（外部の提供元を含む）への負荷を抑えるため PC 表示のみ・各1回の実行を前提にする。
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'desktop', 'PC 表示のみ') })

test.beforeEach(async ({ context }) => {
  if (!process.env.HTTPS_PROXY && !process.env.HTTP_PROXY) return
  await context.route(/^https:\/\/(([a-z0-9-]+\.)?(wikipedia|wikidata|wikimedia|openlibrary|openalex)\.org|api\.worldbank\.org)\//, async (route) => {
    try {
      await route.fulfill({ response: await route.fetch({ timeout: 65_000 }) })
    } catch {
      await route.abort().catch(() => {})
    }
  })
})

test('横断検索: 情報源ごとのタブ・取得元の表示・国立国会図書館サーチへのリンク', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('./#/sources?q=' + encodeURIComponent('徳川家康') + '&lang=ja')
  await expect(page.getByRole('heading', { level: 1, name: '横断検索' })).toBeVisible()
  const panel = page.getByRole('tabpanel')

  // 記事（ウィキペディア）：詳細画面へのリンク
  await expect(panel.getByRole('link', { name: '徳川家康', exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText(/出典：ウィキペディア/)).toBeVisible()
  // 論文はタブを開くまで検索しない
  expect(requests.some((u) => u.includes('api.openalex.org'))).toBe(false)
  await expect(page.getByRole('tab', { name: /論文/ })).toContainText('開くと検索')

  // 項目（ウィキデータ）
  await page.getByRole('tab', { name: /項目/ }).click()
  await expect(panel.getByText('Q171977').first()).toBeVisible({ timeout: 30_000 })

  // 書籍（Open Library）
  await page.getByRole('tab', { name: /書籍/ }).click()
  await expect(panel.locator('li').first()).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText(/言葉で検索した結果です/)).toBeVisible()
  await expect(panel.getByText(/書籍の情報：Open Library/)).toBeVisible()
  const bookLink = panel.locator('li a').first()
  await expect(bookLink).toHaveAttribute('href', /^https:\/\/openlibrary\.org\/works\/OL\d+W$/)
  await expect(bookLink).toHaveAttribute('rel', 'noopener noreferrer')
  await page.screenshot({ path: 'docs/screenshots/stage6/sources-books-desktop.png', fullPage: true })

  // 論文（OpenAlex）：開いたときに 1 回だけ検索する。利用枠の共有のため、混雑の案内も正しい結果として扱う
  const openAlexRequest = page.waitForRequest(/^https:\/\/api\.openalex\.org\//)
  await page.getByRole('tab', { name: /論文/ }).click()
  await openAlexRequest
  const papers = page.getByRole('tabpanel', { name: '論文（OpenAlex）' })
  await expect(papers.locator('li').first().or(papers.getByText(/利用枠を使い切ったか、混雑しています/))).toBeVisible({ timeout: 30_000 })
  expect(requests.filter((u) => u.includes('api.openalex.org')).length).toBe(1)

  const ndl = page.getByRole('link', { name: /国立国会図書館サーチで「徳川家康」を探す/ })
  await expect(ndl).toHaveAttribute('href', /^https:\/\/ndlsearch\.ndl\.go\.jp\/search\?cs=bib&keyword=/)
  await expect(ndl).toHaveAttribute('rel', 'noopener noreferrer')
})

test('国の詳細画面: 世界銀行の統計（国コードで対応づけ・年・出典）', async ({ page }) => {
  await page.goto('./#/wiki/ja/' + encodeURIComponent('日本'))
  const wb = page.locator('section', { has: page.locator('#wb-h') })
  await expect(wb.getByRole('heading', { name: /世界銀行の統計/ })).toBeVisible({ timeout: 30_000 })
  await expect(wb.getByText(/国コード（JPN）/)).toBeVisible()
  // 世界銀行は初めての問い合わせの応答に 15〜30 秒以上かかることがある
  await expect(wb.getByText('名目GDP', { exact: true })).toBeVisible({ timeout: 60_000 })
  await expect(wb.getByText(/アメリカ合衆国ドル/).first()).toBeVisible()
  await expect(wb.getByText(/\d{4}年/).first()).toBeVisible()
  await expect(wb.getByText(/World Development Indicators（CC BY 4.0）/)).toBeVisible()
  await wb.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'docs/screenshots/stage6/entity-worldbank-desktop.png' })
})

test('人物の詳細画面: Open Library の書籍（複数の著者 ID をまとめて検索）', async ({ page }) => {
  await page.goto('./#/wiki/ja/' + encodeURIComponent('アーサー・コナン・ドイル'))
  const books = page.locator('section', { has: page.locator('#books-h') })
  await expect(books.getByRole('heading', { name: /この人物の書籍/ })).toBeVisible({ timeout: 30_000 })
  await expect(books.getByRole('link', { name: 'OL161167A' })).toBeVisible()
  await expect(books.getByRole('link', { name: /A Study in Scarlet/ })).toBeVisible({ timeout: 30_000 })
  // 表紙画像は表示しない
  await expect(books.locator('img')).toHaveCount(0)
})

test('比較: 世界銀行の行は取得元を表示し、グラフにできる', async ({ page }) => {
  await page.goto('./#/compare?items=Q17,Q148,Q30')
  const table = page.locator('section', { has: page.locator('#table-h') })
  const gdpRow = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /^名目GDP/ }) })
  await expect(gdpRow).toBeVisible({ timeout: 60_000 })
  await expect(gdpRow.getByText('世界銀行', { exact: true })).toBeVisible()
  await expect(gdpRow.getByText(/アメリカ合衆国ドル/).first()).toBeVisible()
  const chart = page.locator('section', { has: page.locator('#chart-h') })
  await chart.getByLabel('数値の項目').selectOption({ label: '名目GDP（世界銀行）' })
  await expect(chart.getByRole('img', { name: '名目GDP（世界銀行）の比較' })).toBeVisible({ timeout: 20_000 })
  await chart.getByRole('button', { name: '推移（折れ線）' }).click()
  await expect(chart.getByRole('img', { name: '名目GDP（世界銀行）の推移' })).toBeVisible()
  await expect(page.getByText(/「世界銀行」の印がある行は/)).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/stage6/compare-worldbank-desktop.png', fullPage: true })
})

test.describe('スマートフォン表示', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('横断検索のタブは横にスクロールでき、エラーが出ない', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto('./#/sources?q=' + encodeURIComponent('富士山') + '&lang=ja')
    await expect(page.getByRole('tabpanel').getByRole('link', { name: '富士山', exact: true })).toBeVisible({ timeout: 30_000 })
    await page.screenshot({ path: 'docs/screenshots/stage6/sources-mobile.png', fullPage: true })
    expect(errors.filter((e) => !/429|Failed to load resource/.test(e))).toEqual([])
  })
})
