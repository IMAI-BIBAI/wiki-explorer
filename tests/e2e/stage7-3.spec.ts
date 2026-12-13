import { expect, test } from '@playwright/test'

// 第7段階 7-3: スマートフォン（画面幅 360px）・異常系（保存容量不足・通信の切断）の確認。実 API は使わない。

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

test('画面幅 360px で横にはみ出さず、ヘッダーの操作が画面内に収まる', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  for (const path of ['./#/', './#/favorites', './#/history', './#/settings', './#/knowledge-maps', './#/query', './#/about']) {
    await page.goto(path)
    await expect(page.locator('main h1, main h2').first()).toBeVisible()
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over, `${path} の横のはみ出し`).toBeLessThanOrEqual(0)
    const box = await page.getByRole('button', { name: /モードに切り替え/ }).boundingBox()
    expect(box!.x + box!.width, `${path} のテーマ切り替えボタン`).toBeLessThanOrEqual(360)
    // 名前は画面上では隠れても、ホームへのリンクとして読み上げられる
    await expect(page.getByRole('link', { name: 'Wiki Explorer ホーム' })).toBeVisible()
  }
})

test('保存容量が不足しているときは、お気に入りのメモを保存できないと表示する', async ({ page }) => {
  await page.goto('./#/favorites')
  await page.evaluate(() => localStorage.setItem('we:favorites', JSON.stringify([
    { key: 'ja:富士山', lang: 'ja', title: '富士山', category: 'nature', addedAt: '2026-12-01T00:00:00.000Z' },
  ])))
  await page.reload()
  // 以後の保存を容量不足にする
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError') }
  })
  await page.getByRole('button', { name: '富士山 のメモを書く' }).click()
  await page.getByRole('textbox', { name: /メモ（500 字まで/ }).fill('登山の時期')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('保存できませんでした')
})

test('通信が切れたらオフラインと表示し、戻ったら消える', async ({ page, context }) => {
  await page.goto('./#/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText('オフラインです。新しい情報は取得できません。')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('オフラインです。新しい情報は取得できません。')).toBeHidden()
})

test('詳細画面の操作ボタンは、PC でもスマートフォンでも枠の中に収まる（実 API）', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '実 API への負荷を抑えるため PC 表示のみ（中で画面幅を切り替える）')
  for (const width of [1440, 1024, 360]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('./#/wiki/ja/%E5%AF%8C%E5%A3%AB%E5%B1%B1')
    const print = page.getByRole('button', { name: '印刷・PDF' })
    await expect(print).toBeVisible({ timeout: 30_000 })
    const panel = await page.getByRole('heading', { level: 1, name: '富士山' }).locator('xpath=ancestor::section[1]').boundingBox()
    const btn = await print.boundingBox()
    expect(btn!.x + btn!.width, `幅 ${width}px`).toBeLessThanOrEqual(panel!.x + panel!.width)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over, `幅 ${width}px の横のはみ出し`).toBeLessThanOrEqual(0)
  }
})
