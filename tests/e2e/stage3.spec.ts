import { expect, test } from '@playwright/test'

// 第3段階: ウィキデータの関係・条件検索・詳細属性。実 API への負荷を抑えるため PC 表示のみで実行する。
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

test('詳細画面: 概要（もっと読む）・ウィキデータの関係と出典・詳細な属性', async ({ page }) => {
  await page.goto('./#/wiki/ja/' + encodeURIComponent('徳川家康'))
  await expect(page.getByRole('heading', { level: 1, name: '徳川家康' })).toBeVisible({ timeout: 30_000 })

  // 概要は最初は冒頭だけを表示し、「もっと読む」で本文の節（見出し付き）を表示する
  const summary = page.locator('section', { has: page.getByRole('heading', { name: '概要', level: 2 }) })
  await expect(summary.getByRole('button', { name: 'もっと読む' })).toBeVisible()
  await expect(summary.getByRole('heading', { level: 3 })).toHaveCount(0)
  await summary.getByRole('button', { name: 'もっと読む' }).click()
  await expect(summary.getByRole('heading', { level: 3 }).first()).toBeVisible()
  // 広げた後は折りたためる
  await summary.getByRole('button', { name: '折りたたむ' }).click()
  await expect(summary.getByRole('heading', { level: 3 })).toHaveCount(0)
  await summary.getByRole('button', { name: 'もっと読む' }).click()
  await expect(summary.getByRole('button', { name: '折りたたむ' })).toBeVisible()
  await expect(summary.getByRole('button', { name: 'もっと読む' })).toHaveCount(0)

  // 関係（ウィキデータ）
  const rel = page.locator('section', { has: page.getByRole('heading', { name: '関係（ウィキデータ）' }) })
  // グループは名前と件数だけを表示し、押すと中身が開く
  const familyGroup = rel.getByRole('button', { name: /家族・親族\s*\d+件/ })
  await expect(familyGroup).toBeVisible({ timeout: 30_000 })
  await expect(familyGroup).toHaveAttribute('aria-expanded', 'false')
  await expect(rel.locator('li', { hasText: '松平広忠' })).toHaveCount(0)
  await familyGroup.click()
  await expect(familyGroup).toHaveAttribute('aria-expanded', 'true')
  const father = rel.locator('li', { hasText: '松平広忠' }).filter({ hasText: '父' }).first()
  await expect(father).toBeVisible()
  await father.getByRole('button', { name: /出典/ }).click()
  await expect(father.getByRole('link', { name: /ウィキデータで確認/ })).toBeVisible()

  // 詳細な属性（開いたときに取得）
  await page.getByText('詳細な属性（ウィキデータ）').click()
  await expect(page.getByText('P569')).toBeVisible({ timeout: 30_000 })

  await page.screenshot({ path: 'docs/screenshots/stage3/desktop-05-e2e-entity.png' })
})

test('相関図: ウィキデータの関係（実線）とウィキペディアの記事リンク（破線）を区別して表示', async ({ page }) => {
  await page.goto('./#/graph/ja/' + encodeURIComponent('織田信長'))
  await expect(page.getByRole('heading', { name: '「織田信長」の相関図' })).toBeVisible()
  const family = page.getByRole('checkbox', { name: /家族・親族/ })
  await expect(family).toBeVisible()
  // 家族・親族の線が 1 本以上ある
  await expect.poll(async () => Number((await page.locator('label', { has: family }).innerText()).match(/(\d+)\s*$/)?.[1] ?? 0), { timeout: 40_000 }).toBeGreaterThan(0)
  await expect(page.getByText('ウィキペディアの記事リンク（破線）')).toBeVisible()

  // 中心ノードのつながりに関係名（父など）が出る
  const panel = page.locator('aside[aria-label="選択中のノード"]')
  await expect(panel.getByText('つながり')).toBeVisible()
  await expect(panel.getByText(/^(父|母|子|配偶者)$/).first()).toBeVisible()

  // 絞り込み: 家族・親族を外す
  await family.uncheck()
  await expect(family).not.toBeChecked()
  await page.screenshot({ path: 'docs/screenshots/stage3/desktop-06-e2e-graph.png' })
})

test('条件検索: テンプレートで検索し、結果と使用した問い合わせを確認できる', async ({ page }) => {
  // 結果を最大 65 秒待つため、テスト全体の制限時間をそれより長くする（Query Service の混雑時に 60 秒を超えることがある）
  test.setTimeout(120_000)
  await page.goto('./#/query?t=world-heritage')
  await expect(page.getByRole('heading', { name: '世界の世界遺産', level: 2 })).toBeVisible()
  await page.getByRole('button', { name: 'この条件で探す' }).click()
  const results = page.locator('section', { has: page.getByRole('heading', { name: /検索結果/ }) })
  await expect(results.getByRole('listitem').first()).toBeVisible({ timeout: 65_000 })
  expect(await results.getByRole('listitem').count()).toBeGreaterThan(10)
  await results.getByText('使用した問い合わせ（SPARQL）を見る').click()
  await expect(results.locator('pre')).toContainText('wdt:P1435 wd:Q9259')
  await expect(results.getByRole('link', { name: /Wikidata Query Service/ })).toBeVisible()
})

test('条件検索: 候補から項目を選び、入力値を検証する', async ({ page }) => {
  await page.goto('./#/query?t=people-multi')
  // 条件なしでは検索しない
  await page.getByRole('button', { name: 'この条件で探す' }).click()
  await expect(page.getByRole('alert')).toContainText('1 つ以上')

  // 年の範囲外
  await page.getByRole('spinbutton', { name: /生年（から）/ }).fill('99999')
  await page.getByRole('combobox', { name: /職業/ }).fill('小説家')
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'この条件で探す' }).click()
  await expect(page.getByRole('alert')).toContainText('西暦')
})

test('条件検索: 特定人物に関連する人物（関係名を表示）', async ({ page }) => {
  await page.goto('./#/query?t=related-people')
  await page.getByRole('button', { name: 'この条件で探す' }).click()
  const results = page.locator('section', { has: page.getByRole('heading', { name: /検索結果/ }) })
  await expect(results.getByRole('link', { name: '徳川秀忠' })).toBeVisible({ timeout: 65_000 })
  // 両方の項目に登録された同じ事実（家康の子＝秀忠、秀忠の父＝家康）は「子」1 つにまとまる
  await expect(results.locator('li', { hasText: '徳川秀忠' }).getByText('子', { exact: true })).toHaveCount(1)
  await page.screenshot({ path: 'docs/screenshots/stage3/desktop-07-e2e-query.png', fullPage: false })
})
