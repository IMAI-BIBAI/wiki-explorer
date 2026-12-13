# Wiki Explorer（知識探索サイト）

Wikipedia・Wikidata・Wikimedia Commons の公開データを使い、人物・企業・場所・歴史などを検索して関連情報をたどれる静的Webサイトです。サーバー・ログイン・サイト内AI機能はありません。

## 起動方法（ローカル）
```powershell
npm install      # 初回のみ
npm run dev      # → http://localhost:5173/wiki-explorer/
```

## コマンド
| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` | 型チェック＋本番ビルド（`dist/`） |
| `npm run preview` | ビルド結果の確認 |
| `npm test` | 単体テスト（Vitest） |
| `npx playwright test` | E2Eテスト（Microsoft Edge 使用。`CLAUDE.md` 参照） |

## ドキュメント
- [要件定義](docs/requirements.md) / [初回報告](docs/initial-report.md) / [進捗](docs/progress.md)
- [API・利用条件](docs/api-sources.md) / [画像利用方針](docs/image-license-policy.md) / [構成](docs/architecture.md)

## データの出典
ウィキペディア（本文 CC BY-SA 4.0）、ウィキデータ（CC0）、ウィキメディア・コモンズ（画像ごとのライセンス）。本サイトはウィキメディア財団の公式サイトではありません。
