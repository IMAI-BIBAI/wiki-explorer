import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// 第7段階 7-1: 知識マップ（IndexedDB に保存・JSON の書き出し／読み込み・相関図から作る）。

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

test('知識マップ: 作成・メモ・グループ・関係線・名前の変更・再読み込み後も保存・JSON の書き出しと読み込み', async ({ page }, testInfo) => {
  await page.goto('./#/knowledge-maps')
  await expect(page.getByRole('heading', { level: 1, name: '知識マップ' })).toBeVisible()
  await expect(page.getByText('保存済みのマップはありません')).toBeVisible()

  await page.getByRole('button', { name: '新しいマップ' }).click()
  await expect(page).toHaveURL(/#\/knowledge-maps\/[\w-]+$/)
  const title = page.getByRole('textbox', { name: 'マップのタイトル' })
  await title.fill('戦国の人物メモ')

  const tools = page.getByRole('button', { name: 'メモ', exact: true })
  // メモを2つ・グループを1つ追加する
  await tools.click()
  const editor = page.getByRole('region', { name: '選択中のメモ' })
  await editor.getByRole('textbox', { name: '名前' }).fill('調べたいこと')
  await editor.getByRole('textbox', { name: /メモ/ }).fill('桶狭間の戦いの背景')
  await tools.click()
  await page.getByRole('region', { name: '選択中のメモ' }).getByRole('textbox', { name: '名前' }).fill('参考資料')
  await page.getByRole('button', { name: 'グループ', exact: true }).click()
  await page.getByRole('region', { name: '選択中のグループ' }).getByRole('textbox', { name: '名前' }).fill('尾張')

  // 一覧から選び、グループに入れる
  const list = page.getByRole('list', { name: '項目の一覧' })
  await list.getByRole('button', { name: /調べたいこと/ }).click()
  await page.getByRole('region', { name: '選択中のメモ' }).getByRole('combobox', { name: 'グループ' }).selectOption({ label: '尾張' })
  await expect(list.getByRole('button', { name: /調べたいこと/ })).toContainText('メモ・尾張')

  // 一覧から「つなぐ」：始点を選んで押し、相手を選ぶ
  await page.getByRole('button', { name: 'つなぐ', exact: true }).click()
  await expect(page.getByText(/「調べたいこと」からつなぐ相手の項目を選んでください/)).toBeVisible()
  await list.getByRole('button', { name: /参考資料/ }).click()
  const edgeEditor = page.getByRole('region', { name: '選択中の関係線' })
  await expect(edgeEditor).toContainText('調べたいこと → 参考資料')
  await edgeEditor.getByRole('textbox', { name: '関係の名前' }).fill('出典')
  const edges = page.getByRole('list', { name: '関係線の一覧' })
  await expect(edges).toContainText('調べたいこと → 参考資料：出典')
  await expect(edges).toContainText('自分で追加')

  // 自動保存 → 再読み込みしても残る
  await expect(page.getByRole('status').filter({ hasText: '保存済み' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'マップのタイトル' })).toHaveValue('戦国の人物メモ')
  await expect(page.getByText('一覧（項目 3 件・関係線 1 本）')).toBeVisible()
  await expect(page.getByRole('list', { name: '関係線の一覧' })).toContainText('調べたいこと → 参考資料：出典')
  await page.screenshot({ path: `docs/screenshots/stage7/knowledge-map-editor-${testInfo.project.name}.png`, fullPage: true })

  // JSON の書き出し
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^戦国の人物メモ_\d{8}\.json$/)
  const path = await download.path()
  const file = JSON.parse(await readFile(path, 'utf8'))
  expect(file.format).toBe('wiki-explorer-knowledge-map')
  expect(file.attribution).toMatch(/ウィキデータ（CC0）/)
  expect(file.map.nodes).toHaveLength(3)

  // 一覧で読み込み（新しいマップとして追加される）
  await page.getByRole('link', { name: '一覧', exact: true }).click()
  await page.getByLabel('知識マップの JSON ファイル').setInputFiles(path)
  await expect(page.getByText('「戦国の人物メモ」を読み込みました（項目 3 件・関係線 1 本）')).toBeVisible()
  await expect(page.getByRole('link', { name: '戦国の人物メモ' })).toHaveCount(2)

  // 壊れたファイルは読み込まない
  await page.getByLabel('知識マップの JSON ファイル').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"other"}') })
  await expect(page.getByRole('alert')).toContainText('Wiki Explorer の知識マップのファイルではありません')
  await page.screenshot({ path: `docs/screenshots/stage7/knowledge-maps-list-${testInfo.project.name}.png`, fullPage: true })
})

test('設定の「すべて削除」で知識マップも削除される', async ({ page }) => {
  await page.goto('./#/knowledge-maps')
  await page.getByRole('button', { name: '新しいマップ' }).click()
  await expect(page.getByRole('textbox', { name: 'マップのタイトル' })).toHaveValue('新しい知識マップ')
  await page.goto('./#/settings')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'すべて削除' }).click()
  await expect(page.getByText('保存データをすべて削除しました')).toBeVisible()
  await page.goto('./#/knowledge-maps')
  await expect(page.getByText('保存済みのマップはありません')).toBeVisible()
})

test('相関図の「知識マップにする」: 表示中の項目と関係を情報源ごとに写す', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '実 API への負荷を抑えるため PC 表示のみ')
  test.setTimeout(150_000)
  await page.goto('./#/graph/ja/' + encodeURIComponent('織田信長'))
  const button = page.getByRole('button', { name: '知識マップにする' })
  await expect(button).toBeVisible({ timeout: 90_000 })
  await button.click()
  await expect(page).toHaveURL(/#\/knowledge-maps\/[\w-]+$/, { timeout: 20_000 })
  await expect(page.getByRole('textbox', { name: 'マップのタイトル' })).toHaveValue('織田信長 の知識マップ')
  await expect(page.getByText(/^一覧（項目 [1-9]\d* 件・関係線 [1-9]\d* 本）$/)).toBeVisible()

  // 公開データの項目は名前を変えられず、ウィキデータへのリンクを持つ
  // 一覧は 30 件以下なら最初から開いている
  if (!(await page.getByRole('list', { name: '項目の一覧' }).isVisible())) await page.getByText(/^一覧（/).click()
  await page.getByRole('list', { name: '項目の一覧' }).getByRole('button', { name: /^織田信長/ }).click()
  const node = page.getByRole('region', { name: '選択中の項目' })
  await expect(node.getByText('ウィキデータ', { exact: true })).toBeVisible()
  await expect(node.getByRole('link', { name: /ウィキデータ Q171411/ })).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(node.getByRole('textbox', { name: '名前' })).toHaveCount(0)
  await expect(page.getByRole('list', { name: '関係線の一覧' })).toContainText('ウィキデータ')
  await page.screenshot({ path: 'docs/screenshots/stage7/knowledge-map-from-graph-desktop.png', fullPage: true })
})
