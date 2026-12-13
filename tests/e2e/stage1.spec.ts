import { expect, test, type Page } from '@playwright/test'

// 実際の Wikimedia API に接続して確認する（外部 API への負荷を抑えるため件数は最小限）

// 認証付きプロキシの環境では、Playwright のブラウザが中断された通信の後に固まることがあるため、
// 外部への通信を Playwright（Node 側）で中継する。アプリの動作には影響しない（テスト環境だけの回避策）。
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

const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: `docs/screenshots/stage1/${test.info().project.name}-${name}.png`, fullPage })

test.describe('第1段階: 基本検索', () => {
  test('ホーム画面', async ({ page }) => {
    await page.goto('./')
    await expect(page.getByRole('heading', { name: /世界の知識を/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'カテゴリーから探す' })).toBeVisible()
    await expect(page.getByRole('link', { name: /人物/ }).first()).toBeVisible()
    await shot(page, '01-home')
  })

  test('日本語検索 → 検索候補 → 検索結果 → 詳細', async ({ page }) => {
    await page.goto('./')
    const box = page.getByRole('combobox', { name: 'キーワード検索' })
    await box.fill('富士山')
    await expect(page.getByRole('listbox', { name: '検索候補' })).toBeVisible()
    await expect(page.getByRole('option', { name: /富士山/ }).first()).toBeVisible()
    if (test.info().project.name === 'desktop') await shot(page, '02-suggest', false)

    await box.press('Enter')
    await expect(page.getByRole('heading', { name: '「富士山」の検索結果' })).toBeVisible()
    await expect(page.getByText(/約 [\d,]+ 件/)).toBeVisible()
    await expect(page.getByRole('link', { name: '富士山', exact: true })).toBeVisible()
    // カテゴリー判定と画像の取得を待つ
    // SPARQL が混雑している場合は「判定できませんでした」と表示されるのが正しい動作
    await expect(page.getByRole('button', { name: /地理・場所/ }).first().or(page.getByText('カテゴリーを判定できませんでした'))).toBeVisible({ timeout: 30_000 })
    await page.waitForLoadState('networkidle')
    await shot(page, '03-search-ja')

    await page.getByRole('link', { name: '富士山', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: '富士山' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '概要' })).toBeVisible()
    await expect(page.getByText('ライセンス：').first()).toBeVisible()
    await expect(page.getByText('情報取得日時')).toBeVisible()
    await expect(page.getByRole('heading', { name: '関連記事' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await shot(page, '04-entity-fuji')

    // 再読み込みしても表示される（HashRouter）
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: '富士山' })).toBeVisible()
  })

  test('人物の詳細（生年月日・画像クレジット）', async ({ page }) => {
    await page.goto('./#/wiki/ja/' + encodeURIComponent('織田信長'))
    await expect(page.getByRole('heading', { level: 1, name: '織田信長' })).toBeVisible()
    await expect(page.getByText('生年月日')).toBeVisible()
    await expect(page.getByText(/1534年/).first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    await shot(page, '05-entity-person')
  })

  test('英語検索', async ({ page }) => {
    await page.goto('./#/search?q=Mount%20Fuji&lang=en')
    await expect(page.getByRole('heading', { name: '「Mount Fuji」の検索結果' })).toBeVisible()
    await expect(page.getByText('英語版ウィキペディア').first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Mount Fuji', exact: true })).toBeVisible()
  })

  test('曖昧さ回避ページ', async ({ page }) => {
    await page.goto('./#/wiki/ja/' + encodeURIComponent('マーキュリー'))
    await expect(page.getByText('曖昧さ回避ページ').first()).toBeVisible()
    await expect(page.getByRole('heading', { name: /指す可能性のある項目/ })).toBeVisible()
  })

  test('ダークモード', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop')
    await page.goto('./#/wiki/ja/' + encodeURIComponent('トヨタ自動車'))
    await page.getByRole('button', { name: 'ダークモードに切り替え' }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expect(page.getByRole('heading', { level: 1, name: 'トヨタ自動車' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await shot(page, '06-entity-dark')
  })
})

test.describe('異常系（通信を擬似的に失敗させる）', () => {
  test('画像のライセンスを確認できない場合は代替アイコン', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop')
    // Commons が「ファイルなし」を返す状況を再現
    await page.route('https://commons.wikimedia.org/**', (route) =>
      route.fulfill({ json: { batchcomplete: true, query: { pages: [{ title: 'File:X.jpg', missing: true }] } } }))
    await page.goto('./#/wiki/ja/' + encodeURIComponent('織田信長'))
    await expect(page.getByRole('heading', { level: 1, name: '織田信長' })).toBeVisible()
    await expect(page.getByText('ライセンスを確認できる画像がないため表示していません')).toBeVisible()
    await shot(page, '07-no-image', false)
  })

  test('API 通信失敗時にエラー表示と再試行ボタン', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop')
    await page.route('https://ja.wikipedia.org/**', (route) => route.abort('failed'))
    await page.goto('./#/search?q=' + encodeURIComponent('テスト') + '&lang=ja')
    await expect(page.getByRole('alert')).toContainText('通信に失敗しました')
    await expect(page.getByRole('button', { name: '再試行' })).toBeVisible()
    await shot(page, '08-error', false)
  })

  test('利用制限（429）時のメッセージ', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop')
    await page.route('https://ja.wikipedia.org/**', (route) =>
      route.fulfill({ status: 429, headers: { 'Retry-After': '3600', 'Access-Control-Allow-Origin': '*' }, body: '' }))
    await page.goto('./#/search?q=' + encodeURIComponent('テスト') + '&lang=ja')
    await expect(page.getByRole('alert')).toContainText('混雑')
  })

  test('存在しない記事', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop')
    await page.goto('./#/wiki/ja/' + encodeURIComponent('存在しない記事名テスト12345'))
    await expect(page.getByText(/という記事は見つかりませんでした/)).toBeVisible()
  })
})
