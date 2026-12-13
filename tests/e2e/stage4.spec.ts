import { expect, test } from '@playwright/test'

// 第4段階: 年表・地図。実 API への負荷を抑えるため PC 表示のみで実行する。
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'desktop', 'PC 表示のみ') })

// 1×1 の透明な PNG（地図のタイルの代わり）
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

test.beforeEach(async ({ context }) => {
  // OpenStreetMap のタイルサーバーに負荷をかけないよう、テストではタイルを取得しない
  await context.route(/^https:\/\/tile\.openstreetmap\.org\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: BLANK_PNG }))
  if (!process.env.HTTPS_PROXY && !process.env.HTTP_PROXY) return
  await context.route(/^https:\/\/(([a-z0-9-]+\.)?(wikipedia|wikidata|wikimedia|openlibrary|openalex)\.org|api\.worldbank\.org)\//, async (route) => {
    try {
      await route.fulfill({ response: await route.fetch({ timeout: 65_000 }) })
    } catch {
      await route.abort().catch(() => {})
    }
  })
})

test('年表: 精度付きの日付・詳細・一覧・絞り込み・年代の指定', async ({ page }) => {
  await page.goto('./#/timeline/ja/' + encodeURIComponent('徳川家康'))
  await expect(page.getByRole('heading', { level: 1, name: '「徳川家康」の年表' })).toBeVisible({ timeout: 30_000 })

  const birth = page.getByRole('button', { name: /誕生$/ }).first()
  await expect(birth).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: /役職：/ }).first()).toBeVisible()
  // 相手側（戦いの項目）に参加者として登録された出来事
  const battle = page.getByRole('button', { name: /参加した戦い・出来事：三方ヶ原の戦い/ })
  await expect(battle).toBeVisible({ timeout: 30_000 })
  // 日付のない配偶者は年表に置かず、相手側の説明文とリンクを添えて一覧に出す
  await page.getByText(/日付が登録されていない関係（\d+件/).click()
  await expect(page.getByRole('link', { name: '築山殿', exact: true })).toBeVisible()
  await expect(page.getByText('征夷大将軍・徳川家康の正室')).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/stage4/timeline-desktop.png', fullPage: true })

  await battle.click()
  const bPanel = page.locator('section', { has: page.locator('#event-h') })
  await expect(bPanel.getByText(/参加者として登録（P710）/)).toBeVisible()
  await expect(bPanel.getByRole('link', { name: /関係の文を確認/ })).toHaveAttribute('href', /wikidata\.org\/wiki\/Q\d+#/)

  // 出来事の詳細（精度・プロパティ・ウィキデータへのリンク）
  await birth.click()
  const panel = page.locator('section', { has: page.locator('#event-h') })
  await expect(panel.getByText(/精度：日/)).toBeVisible()
  // ユリウス暦で登録された誕生日はグレゴリオ暦に換算して表示し、元の暦は表記しない
  await expect(panel.getByRole('heading', { name: '誕生' }).locator('..').getByText('1543年2月10日')).toBeVisible()
  await expect(panel.getByText(/ユリウス暦/)).toHaveCount(0)
  await expect(panel.getByText('P569', { exact: true })).toBeVisible()
  await expect(panel.getByRole('link', { name: /ウィキデータで確認/ })).toHaveAttribute('href', /wikidata\.org\/wiki\/Q171977/)

  // 絞り込み: 誕生・死去を外すと年表から消える
  await page.getByRole('checkbox', { name: /誕生・死去/ }).uncheck()
  await expect(page.getByRole('button', { name: /誕生$/ })).toHaveCount(0)
  await page.getByRole('checkbox', { name: /誕生・死去/ }).check()

  // 一覧表示
  await page.getByRole('button', { name: '一覧', exact: true }).click()
  await expect(page.getByRole('listitem').filter({ hasText: '1543年' }).first()).toBeVisible()

  // 年代の指定: 入力の検証と表示
  await page.getByLabel('開始の年').fill('1600')
  await page.getByLabel('終了の年').fill('1500')
  await page.getByRole('button', { name: '年代を表示' }).click()
  await expect(page.getByRole('alert')).toContainText('開始の年は終了の年より前')
  await page.getByLabel('終了の年').fill('1620')
  await page.getByRole('button', { name: '年代を表示' }).click()
  await expect(page.getByText('表示中：1600年〜1620年')).toBeVisible()
  await expect(page.getByLabel('年表（横にスクロールできます）')).toBeVisible()
})

test('地図: 関係する場所・著作権表示・地点の選択', async ({ page }) => {
  await page.goto('./#/map/ja/' + encodeURIComponent('葛飾北斎'))
  await expect(page.getByRole('heading', { level: 1, name: '「葛飾北斎」に関係する場所' })).toBeVisible({ timeout: 30_000 })
  // 地図の著作権表示
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')
  const list = page.locator('section', { has: page.getByRole('heading', { name: /地図上の場所/ }) })
  await expect(list).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('path.leaflet-interactive').first()).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/stage4/map-desktop.png', fullPage: true })

  await list.getByRole('button').first().click()
  const panel = page.locator('section', { has: page.locator('#place-h') })
  await expect(panel).toBeVisible()
  await expect(panel.getByText(/北緯|南緯/)).toBeVisible()
  await expect(panel.getByRole('link', { name: /ウィキデータで確認/ }).first()).toHaveAttribute('href', /wikidata\.org\/wiki\/Q5586/)
})

test('相関図との連動: 表示中の項目を地図で見る', async ({ page }) => {
  await page.goto('./#/graph/ja/' + encodeURIComponent('織田信長'))
  await expect(page.getByRole('heading', { level: 1, name: /織田信長.*相関図/ })).toBeVisible({ timeout: 30_000 })
  // 相関図ができてからボタンが出る（ノードが中心の 1 件だけの状態では出さない）
  await expect(page.getByText(/ノード \d{2,}/)).toBeVisible({ timeout: 45_000 })
  await page.getByRole('link', { name: '表示中の項目を地図で見る' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '「織田信長」の相関図の項目の地図' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('section', { has: page.getByRole('heading', { name: /地図上の場所/ }) })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByRole('link', { name: '相関図に戻る' })).toBeVisible()
})

test.describe('スマートフォン表示', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('年表は一覧表示から始まり、地図も表示できる', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto('./#/timeline/ja/' + encodeURIComponent('徳川家康'))
    await expect(page.getByRole('button', { name: '一覧', exact: true })).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 })
    await expect(page.getByRole('listitem').filter({ hasText: '1543年' }).first()).toBeVisible({ timeout: 30_000 })
    await page.screenshot({ path: 'docs/screenshots/stage4/timeline-mobile.png', fullPage: true })

    await page.goto('./#/map/ja/' + encodeURIComponent('葛飾北斎'))
    await expect(page.locator('section', { has: page.getByRole('heading', { name: /地図上の場所/ }) })).toBeVisible({ timeout: 45_000 })
    await page.screenshot({ path: 'docs/screenshots/stage4/map-mobile.png', fullPage: true })
    expect(errors.filter((e) => !/429|Failed to load resource/.test(e))).toEqual([])
  })
})

test('詳細画面: 座標がある項目は小さな地図と年表・地図へのリンク', async ({ page }) => {
  await page.goto('./#/wiki/ja/' + encodeURIComponent('富士山'))
  await expect(page.getByRole('heading', { level: 1, name: '富士山' })).toBeVisible({ timeout: 30_000 })
  const loc = page.locator('section', { has: page.locator('#loc-h') })
  await expect(loc.locator('.leaflet-container')).toBeVisible({ timeout: 20_000 })
  await expect(loc.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')
  await expect(page.getByRole('link', { name: '年表', exact: true }).first()).toHaveAttribute('href', /#\/timeline\/ja\//)
  await expect(page.getByRole('link', { name: '地図', exact: true }).first()).toHaveAttribute('href', /#\/map\/ja\//)
})
