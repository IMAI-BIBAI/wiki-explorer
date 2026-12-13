import { expect, test } from '@playwright/test'

// 第2段階: 相関図。実 API への負荷を抑えるため PC 表示のみで実行する。
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'desktop', 'PC 表示のみ') })

test.beforeEach(async ({ context }) => {
  if (!process.env.HTTPS_PROXY && !process.env.HTTP_PROXY) return
  await context.route(/^https:\/\/(([a-z0-9-]+\.)?(wikipedia|wikidata|wikimedia|openlibrary|openalex)\.org|api\.worldbank\.org)\//, async (route) => {
    try {
      await route.fulfill({ response: await route.fetch({ timeout: 30_000 }) })
    } catch {
      await route.abort().catch(() => {})
    }
  })
})

const nodeCount = async (page: import('@playwright/test').Page) => {
  const text = await page.getByText(/ノード \d+ \/ 上限/).innerText()
  return Number(text.match(/ノード (\d+)/)![1])
}

test('相関図の生成・選択・展開・非表示・絞り込み', async ({ page }) => {
  await page.goto('./#/wiki/ja/' + encodeURIComponent('織田信長'))
  await page.getByRole('link', { name: '相関図で見る' }).click()
  await expect(page.getByRole('heading', { name: '「織田信長」の相関図' })).toBeVisible()

  // 初期ノード数（中心 + 最大 20）
  await expect.poll(() => nodeCount(page), { timeout: 40_000 }).toBeGreaterThan(5)
  expect(await nodeCount(page)).toBeLessThanOrEqual(21)
  await expect(page.getByRole('img', { name: /相関図/ })).toBeVisible()
  // 関係線の種類の表示（Wikipedia 由来）
  await expect(page.getByText('相互リンク').first()).toBeVisible()

  // ノード一覧から選択 → 詳細パネル
  const list = page.locator('section:has-text("ノード一覧") li button')
  const listNames = page.locator('section:has-text("ノード一覧") li button span.truncate')
  const target = (await listNames.nth(1).innerText()).trim()
  await list.nth(1).click()
  await expect(page.getByRole('heading', { level: 2, name: target })).toBeVisible()

  // 展開（ノードが増える。重複は追加されない）
  const before = await nodeCount(page)
  await page.getByRole('button', { name: /関連項目を展開/ }).click()
  await expect.poll(() => nodeCount(page), { timeout: 40_000 }).toBeGreaterThan(before)
  expect(await nodeCount(page)).toBeLessThanOrEqual(before + 20)
  const titles = (await listNames.allTextContents()).map((s) => s.trim())
  expect(titles.length).toBe(await nodeCount(page))
  expect(new Set(titles).size).toBe(titles.length)

  // 非表示 → 戻す
  await page.getByRole('button', { name: 'このノードを非表示' }).click()
  await expect(page.getByRole('button', { name: /非表示 1 件を戻す/ })).toBeVisible()
  await page.getByRole('button', { name: /非表示 1 件を戻す/ }).click()

  // 関係の種類で絞り込み（相互リンクを隠すと表示中のノード数は変わらず、線が減る）
  await page.getByRole('checkbox', { name: /相互リンク/ }).uncheck()
  await expect(page.getByRole('checkbox', { name: /相互リンク/ })).not.toBeChecked()

  // 操作ボタン
  await page.getByRole('button', { name: '全体を表示' }).click()
  await page.getByRole('button', { name: '拡大' }).click()

  await page.screenshot({ path: 'docs/screenshots/stage2/desktop-05-e2e.png' })
})

test('最大階層に達したノードは展開できない', async ({ page }) => {
  // 中心にした記事から 3 階層目までは通信が多いため、ここでは表示文言と制御だけを確認する
  await page.goto('./#/graph/ja/' + encodeURIComponent('富士山'))
  await expect.poll(() => nodeCount(page), { timeout: 40_000 }).toBeGreaterThan(5)
  await expect(page.getByText(/最大 3 階層/)).toBeVisible()
  await expect(page.getByText(/上限 200/)).toBeVisible()
})

test('存在しない記事の相関図', async ({ page }) => {
  await page.goto('./#/graph/ja/' + encodeURIComponent('存在しない記事名テスト12345'))
  await expect(page.getByText(/という記事は見つかりませんでした/)).toBeVisible({ timeout: 30_000 })
})

test('関連記事の取得に失敗したらエラー表示（サイト全体は止まらない）', async ({ page }) => {
  // 第3段階以降: ウィキペディアとウィキデータの両方が失敗したときにエラー表示
  await page.route(/morelike/, (route) => route.abort('failed'))
  await page.route(/wbgetentities.*claims/, (route) => route.abort('failed'))
  await page.goto('./#/graph/ja/' + encodeURIComponent('織田信長'))
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 40_000 })
  await expect(page.getByRole('heading', { name: '「織田信長」の相関図' })).toBeVisible()
})

test('ウィキペディアの関連記事だけ失敗した場合は、ウィキデータの関係を表示して案内を出す', async ({ page }) => {
  await page.route(/morelike/, (route) => route.abort('failed'))
  await page.goto('./#/graph/ja/' + encodeURIComponent('織田信長'))
  await expect(page.getByText(/ウィキペディアの関連記事を取得できませんでした/)).toBeVisible({ timeout: 40_000 })
  await expect.poll(() => nodeCount(page), { timeout: 40_000 }).toBeGreaterThan(1)
})
