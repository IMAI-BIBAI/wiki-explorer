import { defineConfig, devices } from '@playwright/test'

// プロキシ環境など、環境変数 HTTPS_PROXY がある場合はそれを使う（認証情報はファイルに書かない）
function proxyFromEnv() {
  const raw = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy
  if (!raw) return undefined
  try {
    const u = new URL(raw)
    return {
      server: `${u.protocol}//${u.host}`,
      username: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : undefined,
      bypass: 'localhost,127.0.0.1',
    }
  } catch {
    return undefined
  }
}

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1, // 外部 API への同時アクセスを抑える
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173/wiki-explorer/',
    channel: 'msedge', // インストール済みの Microsoft Edge を使う（ブラウザのダウンロード不要）
    proxy: proxyFromEnv(),
    locale: 'ja-JP',
    trace: 'off',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: 'msedge' } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npx vite --port 5173 --strictPort', url: 'http://localhost:5173/wiki-explorer/', reuseExistingServer: true, timeout: 60_000 },
})
