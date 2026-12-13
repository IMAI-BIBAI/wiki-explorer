# 使用API・利用条件

確認日：2026-12-10（開発PCから実際に通信して確認）。規約は変更されるため、段階ごとに再確認すること。

| API | エンドポイント | CORS | 用途（第1段階） |
|---|---|---|---|
| Wikipedia Action API | `https://{ja,en}.wikipedia.org/w/api.php` | `origin=*` で `ACAO: *`、`Api-User-Agent` ヘッダー許可 | 検索、検索候補、概要、代表画像名、関連記事（`morelike:`）、言語間リンク、記事カテゴリー |
| Wikidata Action API | `https://www.wikidata.org/w/api.php` | 同上 | エンティティ（ラベル・説明・文）、ラベル一括取得 |
| Wikidata Query Service | `https://query.wikidata.org/sparql` | `ACAO: *`、`api-user-agent` 許可 | カテゴリー判定（P31/P279） |
| Commons Action API | `https://commons.wikimedia.org/w/api.php` | 同上 | 画像URL・サムネイル・extmetadata（ライセンス） |
| 画像配信 | `https://upload.wikimedia.org/` | `ACAO: *` | サムネイル表示 |
| OSM タイル | `https://tile.openstreetmap.org/` | `ACAO: *` | 第4段階で使用予定（現在は座標から外部地図へのリンクのみ） |

## 利用上の注意（アプリ側の実装）
- 秘密キー不要・無料。識別用に `Api-User-Agent: WikiExplorer/0.1 (...)` を送る（ブラウザは User-Agent を変更できないため）。
  - User-Agent のないアクセス（Node から素の fetch など）は 429/403 になる。
- 同時通信：通常2件、SPARQL 1件。タイムアウト15秒（SPARQL 20秒・タイムアウト時の再試行なし）。
- 429/503 は `Retry-After` に従い1回だけ再試行（20秒を超える指示なら待たずにエラー表示）。
- MediaWiki はエラーでも HTTP 200 で `{error}` を返すため `parseMediaWiki` で検出。
- WDQS は1クエリ約60秒の上限と利用者ごとの処理時間制限あり。`LIMIT` を必ず付ける。
- 共有回線（プロキシなど）では他の利用者と合わせて利用制限に達することがある。

## ライセンス
- Wikipedia 本文：CC BY-SA 4.0（表示箇所に出典リンクとライセンスを表示）
- Wikidata：CC0 1.0
- Commons 画像：ファイルごと（[image-license-policy.md](image-license-policy.md)）
