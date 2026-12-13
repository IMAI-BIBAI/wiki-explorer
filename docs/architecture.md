# システム構成

```
ブラウザ（React SPA, HashRouter）
 ├─ pages/ features/ components/   画面
 ├─ hooks/queries.ts               TanStack Query（キャッシュ24h、段階的取得）
 ├─ services/providers/explorer.ts 複数APIを組み合わせて共通形式を作る
 ├─ adapters/                      API形式 → types/models.ts（共通形式）
 ├─ services/{wikipedia,wikidata,commons}/  APIごとの取得＋Zod検証
 ├─ services/http/httpClient.ts    同時通信数・タイムアウト・429/Retry-After・再試行
 └─ storage/localStore.ts          LocalStorage（設定・履歴・お気に入り、Zod検証）
        │ HTTPS（CORS, origin=*）
        ▼
 Wikipedia / Wikidata / WDQS / Commons（無料公開API）

GitHub Pages：dist/ の静的ファイルを配信（公開は利用者の承認後）
```

## 主な設計判断
- 画面は共通形式（`Entity`・`SearchResult`・`ImageAsset` など）だけを扱い、API仕様の変更は services/adapters で吸収する。
- 識別子は QID を優先。QID がなければ `wikipedia-ja:タイトル`。
- 詳細画面は Wikipedia＋Wikidata（＋ラベル・画像）を取得した時点で表示し、遅い SPARQL（カテゴリー判定）と関連記事は後から反映する。
- 判定できないカテゴリーは「その他」と推測せず未判定として表示する。
- 日付は Wikidata の精度・暦を保持する `WikiTime` で扱う（紀元前・ユリウス暦対応、精度より細かい値は持たない）。

## 画面とルート
| ID | 画面 | ルート | 状態 |
|---|---|---|---|
| S01 | ホーム | `#/` | 第1段階 |
| S02 | 検索結果 | `#/search?q=&lang=&cat=` | 第1段階 |
| S03 | 詳細 | `#/wiki/:lang/:title` | 第1段階 |
| S04 | 設定 | `#/settings` | 第1段階 |
| S05 | サイト情報 | `#/about` | 第1段階 |
| S13 | お気に入り | `#/favorites` | 第1段階（最小限） |
| S14 | 検索履歴 | `#/history` | 第1段階（最小限） |
| S06 | 相関図 | `#/graph/:lang/:title` | 第2段階（遅延読み込み） |
| S08 | 条件検索 | `#/query?t=&<条件>&go=1` | 第3段階（遅延読み込み） |
| その他 | 年表・地図など | — | 「準備中」表示 |

## 第3段階で追加した構成
- `config/relations.json`：関係プロパティ（PID・表示名・逆向きの名前・グループ・色）。関係の追加はこのファイルだけで行う
- `adapters/relations.ts`：Wikidata の文 → `Relation`（主語・PID・目的語・ランク・期間・出典）
- `services/providers/relations.ts`：この項目からの関係（wbgetentities）＋他の項目からの関係（SPARQL）→ `RelationView`
- `features/graph/graphModel.ts`：相関図への反映（ノードID、重複排除、上限、表示名の向き）
- `config/query-templates.json` ＋ `services/query/sparqlBuilder.ts`：条件検索のテンプレート。値は検証済みのもの（`wd:Q…`、整数の年、選択肢）だけを埋め込む
- `services/query/runQuery.ts`：Query Service の結果 → 一覧用の共通形式
- SPARQL は同時1件、通常 20 秒、条件検索 58 秒で打ち切り。時刻はグレゴリオ暦・紀元後のみ採用（それ以外は推測せず表示しない）
