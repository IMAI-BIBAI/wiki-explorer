# Wiki Explorer — Claude Code 向けプロジェクト指示書

Wikipedia・Wikidata・Wikimedia Commons の公開データで知識を視覚的に探索する**静的Webサイト**（GitHub Pages で公開予定）。
詳細な要件は [docs/requirements.md](docs/requirements.md)、進捗は [docs/progress.md](docs/progress.md) を必ず先に読むこと。

## 絶対に守る制約
- サーバー・外部DB・有料API・秘密APIキー・ログイン・**サイト内AI機能**は使わない。処理はすべてブラウザ内。
- GitHub Pages 上で動かない機能を作らない（HashRouter、`vite.config.ts` の `base: '/wiki-explorer/'`）。
- 取得できない情報は「未取得」と表示し、**推測で補完しない**（日付の精度、カテゴリー、数値の0扱いなど）。
- Wikipedia の記事リンク・類似記事は確定した関係として扱わない（相関図では破線）。
- 画像は Commons の extmetadata でライセンスを確認したものだけ表示（PD / CC0 / CC BY / CC BY-SA）。判定は `src/services/commons/licensePolicy.ts` に集約。詳細は [docs/image-license-policy.md](docs/image-license-policy.md)。
- 外部テキスト（作者名など）は `stripHtml` でテキスト化。`dangerouslySetInnerHTML` は使わない。外部リンクは `rel="noopener noreferrer"`。
- SPARQL に入力値を連結する場合は QID/PID/日付を検証してから（`isQid` など）。

## 開発の進め方
- 段階的開発（第1〜7段階）。**利用者の承認なしに次の段階へ進まない**。各段階: 計画→承認→実装→テスト→画面確認→報告→承認。
- **GitHub への push・公開は利用者の承認が必要**（2026-12-13：`IMAI-BIBAI/wiki-explorer`（Public）への push を承認済み。個人の所属に関する情報は公開しない）。Git 2.55 はインストール済み。
- 親フォルダー `2026年度` は別のリポジトリ（`IMAI-BIBAI/2026--`）。wiki-explorer は独立したリポジトリ `wiki-explorer` として公開する想定（Pages の公開先 `/wiki-explorer/` に合わせる）。
- 第1〜7段階は完了（2026-12-13）。デザインは利用者が承認済み（2026-12-13）。
- ライブラリは必要な段階で導入する（相関図 Cytoscape.js=第2段階、地図 Leaflet=第4段階など）。
- 報告は日本語。実行していないテストを成功と報告しない。

## 構成（データの流れ）
`services/<api>/`（API ごとの取得・Zod 検証）→ `adapters/`（共通形式へ変換）→ `services/providers/explorer.ts`（組み合わせ）→ `hooks/queries.ts`（TanStack Query、キャッシュ24h）→ `pages/`・`features/`。
通信は必ず `services/http/httpClient.ts` の `fetchJson` を通す（同時2件・SPARQL 1件、タイムアウト、429/Retry-After、`Api-User-Agent`）。
カテゴリー定義は `src/config/categories.json`（P31 と上位2階層の P279 で判定）。

## コマンド
- `npm run dev` → http://localhost:5173/wiki-explorer/
- `npm run typecheck` / `npm test`（Vitest 単体）/ `npm run build`
- E2E（Edge 使用）: 開発サーバー起動後 `$env:E2E_BASE_URL="http://127.0.0.1:5173/wiki-explorer/"; npx playwright test`
  - 認証付きプロキシの環境では Playwright のブラウザ通信が中断後に固まることがあるため、テストは外部通信を Node 側で中継している（`tests/e2e/stage1.spec.ts` の beforeEach）。
  - 実 API を使うため連続実行すると Wikimedia から 429 が返る。繰り返し実行しないこと。

## 環境メモ
- Windows / PowerShell 5.1 / Node 24 / npm 11。プロキシ環境では環境変数 `HTTP(S)_PROXY` を使う。**プロキシ認証情報をファイルやログに書かない**。
