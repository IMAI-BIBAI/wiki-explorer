import { expect, test } from '@playwright/test'

// 第5段階: 比較・グラフ・ランキング。実 API への負荷を抑えるため PC 表示のみで実行する。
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

test('比較: 表（単位・基準年・未取得）と各グラフ・対象の削除', async ({ page }) => {
  // 日本・中華人民共和国・アメリカ合衆国
  await page.goto('./#/compare?items=Q17,Q148,Q30')
  await expect(page.getByRole('heading', { level: 1, name: '比較' })).toBeVisible()
  const table = page.locator('section', { has: page.locator('#table-h') })
  // 人口はウィキデータの行と世界銀行の行がある（第6段階）。ここではウィキデータの行を見る
  await expect(table.getByRole('rowheader', { name: /^人口\s*その地域/ })).toBeVisible({ timeout: 30_000 })
  const popRow = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /^人口\s*その地域/ }) })
  await expect(popRow.getByText(/人/).first()).toBeVisible()
  await expect(popRow.getByText(/時点/).first()).toBeVisible()
  // 面積はグラフと同じ km² で表記する
  const areaRow = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /^面積\s*面積（P2046）/ }) })
  await expect(areaRow.getByText(/km²/).first()).toBeVisible()
  await expect(areaRow.getByText(/平方キロメートル\s*$/)).toHaveCount(0)

  const chart = page.locator('section', { has: page.locator('#chart-h') })
  await chart.getByLabel('数値の項目').selectOption({ label: '人口' })
  await expect(chart.getByRole('img', { name: '人口の比較' })).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: 'docs/screenshots/stage5/compare-desktop.png', fullPage: true })

  await chart.getByRole('button', { name: '円グラフ' }).click()
  await expect(chart.getByRole('img', { name: '人口の割合' })).toBeVisible()
  await chart.getByRole('button', { name: '推移（折れ線）' }).click()
  await expect(chart.getByRole('img', { name: '人口の推移' })).toBeVisible()
  await chart.getByRole('button', { name: 'ランキング' }).click()
  await expect(chart.getByRole('img', { name: '人口のランキング' })).toBeVisible()
  await chart.getByText('表で見る').click()
  await expect(chart.getByRole('columnheader', { name: '順位' })).toBeVisible()

  // 標高は足し合わせられないので円グラフにしない
  const options = await chart.getByLabel('数値の項目').locator('option').allTextContents()
  expect(options).toContain('面積')

  // 対象を外す
  await page.getByRole('button', { name: /アメリカ合衆国を比較から外す/ }).click()
  await expect(page).toHaveURL(/items=Q17,Q148$/)
  await expect(page.getByText('比べる対象（2/5）')).toBeVisible()
})

test('比較: 売上高（同じ通貨なら比べ、基準年が異なれば注意を出す）', async ({ page }) => {
  // トヨタ自動車とアップル（ウィキデータではどちらも米ドルで登録。2026-12-11 時点で基準年は 2024年と2026年）
  // 通貨が異なる場合に比べないことは単体テスト（compare.test.ts）で確認している
  await page.goto('./#/compare?items=Q53268,Q312')
  const chart = page.locator('section', { has: page.locator('#chart-h') })
  await expect(chart.getByLabel('数値の項目')).toBeVisible({ timeout: 30_000 })
  const labels = await chart.getByLabel('数値の項目').locator('option').allTextContents()
  test.skip(!labels.includes('売上高'), 'ウィキデータに売上高が登録されていない')
  await chart.getByLabel('数値の項目').selectOption({ label: '売上高' })
  await expect(chart.getByRole('img', { name: '売上高の比較' })).toBeVisible({ timeout: 20_000 })
  await expect(chart.getByText(/単位：アメリカ合衆国ドル/)).toBeVisible()
  await expect(chart.getByText(/基準年が対象ごとに異なります/)).toBeVisible()
})

test('詳細画面から比較に追加', async ({ page }) => {
  await page.goto('./#/wiki/ja/' + encodeURIComponent('富士山'))
  await expect(page.getByRole('heading', { level: 1, name: '富士山' })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: '比較に追加' }).click()
  await expect(page.getByRole('button', { name: '比較に追加済み' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: /比較を見る（1）/ }).click()
  await expect(page.getByText('比べるには、もう1件以上追加してください。')).toBeVisible()
  await expect(page.locator('section', { has: page.locator('#table-h') }).getByRole('link', { name: '富士山' })).toBeVisible({ timeout: 30_000 })
})

test('ランキング: 日本の都道府県の人口', async ({ page }) => {
  await page.goto('./#/ranking?t=jp-pref-population')
  await expect(page.getByRole('heading', { name: '日本の都道府県の人口（上位47件）' })).toBeVisible()
  const rows = page.locator('table tbody tr')
  await expect(rows).toHaveCount(47, { timeout: 60_000 })
  await expect(rows.first()).toContainText('東京都')
  await expect(page.getByRole('img', { name: /横棒グラフ/ })).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/stage5/ranking-desktop.png', fullPage: true })
})

test.describe('スマートフォン表示', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('比較の表は横にスクロールでき、グラフも表示できる', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto('./#/compare?items=Q17,Q148,Q30')
    await expect(page.locator('section', { has: page.locator('#chart-h') }).getByRole('img')).toBeVisible({ timeout: 30_000 })
    await page.screenshot({ path: 'docs/screenshots/stage5/compare-mobile.png', fullPage: true })
    expect(errors.filter((e) => !/429|Failed to load resource/.test(e))).toEqual([])
  })
})
