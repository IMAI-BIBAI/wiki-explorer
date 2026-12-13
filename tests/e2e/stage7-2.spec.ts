import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'

// 第7段階 7-2: お気に入り（分類・並び替え・メモ・JSON バックアップ）、取得データの一時保存（IndexedDB）、
// CSV・PNG の書き出し、印刷（PDF）用の表示。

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

const favorites = [
  { key: 'ja:織田信長', lang: 'ja', title: '織田信長', qid: 'Q171977', description: '戦国武将', category: 'person', addedAt: '2026-12-01T00:00:00.000Z' },
  { key: 'ja:姫路城', lang: 'ja', title: '姫路城', qid: 'Q188754', description: '兵庫県の城', category: 'architecture', addedAt: '2026-12-03T00:00:00.000Z' },
  { key: 'ja:徳川家康', lang: 'ja', title: '徳川家康', qid: 'Q171411', description: '戦国武将', category: 'person', addedAt: '2026-12-02T00:00:00.000Z' },
]

async function seedFavorites(page: Page) {
  await page.goto('./#/favorites')
  await page.evaluate((f) => localStorage.setItem('we:favorites', JSON.stringify(f)), favorites)
  await page.reload()
}

const names = (page: Page) => page.locator('main li a span.font-bold').allInnerTexts()

test('お気に入り: カテゴリーで絞り込み・並び替え・メモ・JSON の書き出しと読み込み', async ({ page }, testInfo) => {
  await seedFavorites(page)
  await expect(page.getByRole('heading', { level: 1, name: 'お気に入り' })).toBeVisible()

  // 既定は登録の新しい順
  expect((await names(page)).map((s) => s.split(/\s/)[0])).toEqual(['姫路城', '徳川家康', '織田信長'])
  await page.getByRole('combobox', { name: /並び替え/ }).selectOption({ label: '登録の古い順' })
  expect((await names(page)).map((s) => s.split(/\s/)[0])).toEqual(['織田信長', '徳川家康', '姫路城'])

  // カテゴリーで絞り込み
  const filters = page.getByRole('group', { name: 'カテゴリーで絞り込む' })
  await filters.getByRole('button', { name: /人物（2）/ }).click()
  expect(await names(page)).toHaveLength(2)
  await filters.getByRole('button', { name: /すべて（3）/ }).click()

  // メモを書いて保存 → 再読み込みしても残る
  await page.getByRole('button', { name: '織田信長 のメモを書く' }).click()
  await page.getByRole('textbox', { name: /メモ（500 字まで/ }).fill('桶狭間の戦い（1560年）を調べる')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('桶狭間の戦い（1560年）を調べる')).toBeVisible()
  await page.reload()
  await expect(page.getByText('桶狭間の戦い（1560年）を調べる')).toBeVisible()
  await page.screenshot({ path: `docs/screenshots/stage7/favorites-${testInfo.project.name}.png`, fullPage: true })

  // JSON の書き出し
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON で書き出す' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^wiki-explorer-backup_\d{8}\.json$/)
  const path = await download.path()
  const file = JSON.parse(await readFile(path, 'utf8'))
  expect(file.format).toBe('wiki-explorer/backup')
  expect(file.schemaVersion).toBe(1)
  expect(file.favorites).toHaveLength(3)
  expect(file.favorites.find((f: { title: string }) => f.title === '織田信長').memo).toBe('桶狭間の戦い（1560年）を調べる')

  // 2 件を外してから読み込む → 2 件追加、1 件は二重に登録しない。設定は読み込まない（キャンセル）
  await page.getByRole('button', { name: '姫路城 をお気に入りから外す' }).click()
  await page.getByRole('button', { name: '徳川家康 をお気に入りから外す' }).click()
  page.once('dialog', (d) => d.dismiss())
  await page.getByLabel('バックアップの JSON ファイル').setInputFiles(path)
  await expect(page.getByRole('status').filter({ hasText: 'お気に入りを 2 件追加しました' })).toContainText('登録済みの 1 件は二重に登録していません')
  expect(await names(page)).toHaveLength(3)

  // 形式の違うファイルは読み込まない
  await page.getByLabel('バックアップの JSON ファイル').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"other"}') })
  await expect(page.getByRole('status').filter({ hasText: '読み込めませんでした' })).toBeVisible()
})

test('知識マップ: PNG の書き出しと印刷用の表示', async ({ page }, testInfo) => {
  await page.goto('./#/knowledge-maps')
  await page.getByRole('button', { name: '新しいマップ' }).click()
  await page.getByRole('textbox', { name: 'マップのタイトル' }).fill('PNG の確認')
  await page.getByRole('button', { name: 'メモ', exact: true }).click()
  await page.getByRole('region', { name: '選択中のメモ' }).getByRole('textbox', { name: '名前' }).fill('調べたいこと')

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PNG', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^PNG の確認_\d{8}\.png$/)
  const png = await readFile(await download.path())
  // PNG の先頭の印
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(png.length).toBeGreaterThan(5000)
  if (testInfo.project.name === 'desktop') await writeFile('docs/screenshots/stage7/export-knowledge-map.png', png)

  // 印刷用の表示：ヘッダー・操作ボタンを隠し、URL・出典を書き足す
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('header').first()).toBeHidden()
  await expect(page.getByRole('button', { name: 'PNG', exact: true })).toBeHidden()
  await expect(page.getByText('Wiki Explorer で作成（印刷日時：')).toBeVisible()
  await expect(page.getByText(/^ページ：http/)).toBeVisible()
  await page.emulateMedia({ media: 'screen' })
  await expect(page.getByText('Wiki Explorer で作成（印刷日時：')).toBeHidden()
})

test('検索結果の CSV・一時保存（再読み込みしても検索を繰り返さない）・相関図の PNG', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '実 API への負荷を抑えるため PC 表示のみ')
  test.setTimeout(150_000)

  await page.goto('./#/search?q=%E7%B9%94%E7%94%B0%E4%BF%A1%E9%95%B7&lang=ja')
  await expect(page.getByRole('heading', { level: 1, name: /「織田信長」の検索結果/ })).toBeVisible()
  const csvButton = page.getByRole('button', { name: 'CSV', exact: true })
  await expect(csvButton).toBeVisible({ timeout: 30_000 })

  const downloading = page.waitForEvent('download')
  await csvButton.click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^検索_織田信長_\d{8}\.csv$/)
  const buf = await readFile(await download.path())
  expect(buf.subarray(0, 3).toString('hex')).toBe('efbbbf') // BOM
  const text = buf.toString('utf8').slice(1)
  const lines = text.split('\r\n')
  expect(lines[0]).toBe('順位,記事名,説明,概要,カテゴリー,曖昧さ回避,QID,ウィキペディア,ウィキデータ')
  expect(lines[1]).toMatch(/^1,織田信長,/)
  expect(text).toContain('出典：ウィキペディア（CC BY-SA 4.0）')

  // 一時保存が書き込まれるのを待ってから再読み込みし、検索の通信が起きないことを確かめる
  await page.waitForTimeout(2500)
  const searchRequests: string[] = []
  page.on('request', (r) => { if (/wikipedia\.org\/w\/api\.php.*list=search/.test(r.url()) && !r.url().includes('morelike')) searchRequests.push(r.url()) })
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: /「織田信長」の検索結果/ })).toBeVisible()
  await expect(page.locator('main ul li').first()).toBeVisible()
  await page.waitForTimeout(1000)
  expect(searchRequests).toHaveLength(0)

  // 相関図の PNG（出典・画像クレジット付き）
  await page.goto('./#/graph/ja/%E7%B9%94%E7%94%B0%E4%BF%A1%E9%95%B7')
  const pngButton = page.getByRole('button', { name: /PNG 画像で保存/ })
  await expect(page.getByRole('button', { name: '知識マップにする' })).toBeVisible({ timeout: 90_000 })
  const pngDownloading = page.waitForEvent('download', { timeout: 60_000 })
  await pngButton.click()
  const pngDownload = await pngDownloading
  expect(pngDownload.suggestedFilename()).toMatch(/^相関図_織田信長_\d{8}\.png$/)
  const png = await readFile(await pngDownload.path())
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await expect(page.getByRole('status').filter({ hasText: '保存しました' })).toBeVisible()
  const status = await page.getByRole('status').filter({ hasText: '保存しました' }).innerText()
  await writeFile('docs/screenshots/stage7/export-graph.png', png)
  console.log(`相関図の PNG：${png.length} バイト／${status}`)
})

test('比較: CSV・グラフの PNG・印刷用の表示', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '実 API への負荷を抑えるため PC 表示のみ')
  test.setTimeout(120_000)
  // 日本・ドイツ
  await page.goto('./#/compare?items=Q17,Q183')
  await expect(page.getByRole('heading', { name: '比較表' })).toBeVisible({ timeout: 60_000 })

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^比較_\d{8}\.csv$/)
  const text = (await readFile(await download.path())).toString('utf8').slice(1)
  const lines = text.split('\r\n')
  expect(lines[0]).toBe('対象,QID,項目,プロパティ・指標,値,単位,時点,登録値（換算前）,情報源')
  expect(lines.find((l) => /^日本,Q17,面積,P2046,/.test(l))).toMatch(/,km²,/)
  expect(text).toContain('出典：ウィキデータ（CC0）')

  // グラフの PNG
  const pngDownloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PNG', exact: true }).first().click()
  const pngDownload = await pngDownloading
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/)
  const png = await readFile(await pngDownload.path())
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await writeFile('docs/screenshots/stage7/export-chart.png', png)

  // 印刷用の表示
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('header').first()).toBeHidden()
  await expect(page.getByRole('button', { name: '印刷・PDF' })).toBeHidden()
  await expect(page.getByText('Wiki Explorer で作成（印刷日時：')).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/stage7/print-compare-desktop.png', fullPage: true })
})

test('詳細・年表: 印刷用の表示（年表は日付順の一覧で印刷する）', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '実 API への負荷を抑えるため PC 表示のみ')
  test.setTimeout(120_000)
  await page.goto('./#/wiki/ja/%E5%A7%AB%E8%B7%AF%E5%9F%8E')
  await expect(page.getByRole('heading', { level: 1, name: '姫路城' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: '印刷・PDF' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('button', { name: '印刷・PDF' })).toBeHidden()
  await expect(page.getByText('Wiki Explorer で作成（印刷日時：')).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/stage7/print-entity-desktop.png', fullPage: true })
  await page.emulateMedia({ media: 'screen' })

  await page.goto('./#/timeline/ja/%E5%A7%AB%E8%B7%AF%E5%9F%8E')
  await expect(page.getByRole('heading', { level: 1, name: /「姫路城」の年表/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '年表', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.emulateMedia({ media: 'print' })
  // 印刷では年表の図の代わりに日付順の一覧
  await expect(page.locator('ol.print-only li').first()).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: 'docs/screenshots/stage7/print-timeline-desktop.png', fullPage: true })
})
