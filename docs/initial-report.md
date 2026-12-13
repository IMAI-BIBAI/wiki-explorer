# Wiki Explorer 初回報告書（計画・環境確認）

- 作成日：2026-12-10
- 対象：要件定義書 Version 3.0（[requirements.md](requirements.md)）
- 状態：**承認待ち**。この報告書と要件定義書以外のファイル作成、インストール、GitHub公開は行っていません。

---

## 1. 要件定義の理解内容

- Wikipedia（日・英）、Wikidata、Wikimedia Commons、OpenStreetMapの無料公開データを、ブラウザから直接取得して可視化する**静的Webサイト**を作る。
- 中心機能は**相関図**。ほかに知識マップ、年表、地図、比較、グラフ、条件検索、お気に入り、履歴、出力機能を持つ。
- 制約：サーバー・外部DB・有料API・サイト内AI・ログインはすべて不要（禁止）。公開はGitHub Pages、運用費用は0円。
- データの扱い：推測で補完しない（未取得は「未取得」と表示）。Wikipediaの記事リンクは確定した関係として扱わない（破線）。ライセンスを確認した画像だけを表示する。
- 進め方：7段階に分けて開発し、各段階で計画→承認→実装→テスト→公開確認→報告→承認の順に進める。

## 2. GitHub Pagesでの実現可能性

**結論：全機能を静的サイトとして実現できる見込みです。**

開発PCから実際に通信し、各APIがブラウザからの直接通信（CORS）に対応していることを確認しました（2026-12-10）。

| API | 結果 | 備考 |
|---|---|---|
| ja.wikipedia.org Action API（`origin=*`） | 200 / `ACAO: *` | User-Agentがない通信は429になった（後述） |
| ja.wikipedia.org REST（page/summary） | 200 / `ACAO: *` | |
| www.wikidata.org Action API | 200 / `ACAO: *` | |
| commons.wikimedia.org Action API（extmetadata） | 200 / `ACAO: *` | |
| query.wikidata.org/sparql | 200 / `ACAO: *` | User-Agentがない通信は403になった |
| tile.openstreetmap.org | 200 / `ACAO: *` | |

- 429・403は、User-Agentを付けずにNodeから通信した場合にだけ発生しました。ブラウザは常にUser-Agentを送るため、公開サイトでは問題にならない見込みです。ただし**ブラウザ上での最終確認は第1段階の公開確認で行います**（まだ確認できていません）。
- 再読み込み時の404はHashRouter（`/#/entity/...`）で回避します。

## 3. 技術構成の妥当性

推奨構成はおおむね妥当です。変更・補足の提案は次のとおりです。

| 項目 | 判断 | 理由・提案 |
|---|---|---|
| React + TypeScript + Vite | 採用 | 静的出力でき、GitHub Pagesとの相性がよい |
| Tailwind CSS（v4） | 採用 | ダークモードやレスポンシブ対応が容易 |
| Lucide | 採用 | 画像がないときのカテゴリー別アイコンにも使う |
| React Router（HashRouter） | 採用 | |
| TanStack Query | 採用 | キャッシュ・再試行・重複取得の防止に使う |
| Zod | 採用 | APIレスポンスとJSON読み込みの検証に使う |
| Cytoscape.js | 採用（第2段階） | 画像付きノードとPNG出力に対応している |
| **vis-timeline** | **第4段階で再検討** | gzip後でも約150KBと大きい。JavaScriptのDateを使うため、紀元前やユリウス暦の扱いに制約がある。自作のSVG年表（日付の精度を保持できる）と比較してから決めたい |
| Leaflet | 採用（第4段階） | |
| Chart.js | 採用（第5段階） | |
| Dexie | 採用（第3段階以降） | 第1段階はメモリキャッシュとLocalStorageで足りる |
| Vitest | 採用（第1段階） | |
| Playwright | 採用（第1段階） | **インストール済みのMicrosoft Edgeを使う（`channel: 'msedge'`）**。ブラウザ本体（約150MB）をダウンロードしなくて済む |

初期JavaScriptを500KB以内に収めるため、相関図・地図・年表・グラフは画面ごとに遅延読み込み（コード分割）します。

## 4. 要件の矛盾・問題点（実装前の指摘）

| # | 箇所 | 問題 | 提案 |
|---|---|---|---|
| 1 | 6.1・12.3と第7段階 | ホーム画面とヘッダーに「お気に入り」「検索履歴」があるが、機能の実装は第7段階になっている | 第1段階でLocalStorageによる最小限の機能（登録・解除、履歴の保存・削除）を作る。管理画面（並び替え・メモ・JSONバックアップ）は第7段階で作る |
| 2 | 6.2・7.6と第1段階 | 検索結果のカテゴリー表示や代替アイコンにはカテゴリーの判定が必要だが、Wikidata連携は第3段階 | 第1段階でWikidataの`P31`（分類）だけを取得してカテゴリーを判定する。関係性の取得は第3段階で行う |
| 3 | 6.2 カテゴリー絞り込み | Wikipedia検索にはカテゴリーで絞り込む機能がない | 第1段階は取得した結果をカテゴリーで表示上絞り込む。第3段階でWikidata検索の`haswbstatement:P31=…`を使い、正確に絞り込む |
| 4 | 8.6 最小2文字 | 日本語には「桜」「鉄」など1文字で意味のある語が多い | 入力候補の表示は2文字から。Enterによる明示的な検索は1文字から許可する |
| 5 | 7章 | 画像のライセンスは規定されているが、**Wikipedia本文のライセンス（CC BY-SA 4.0）の表示**が規定されていない | 概要文を表示する箇所とサイト情報（S05）に、本文のライセンスと記事へのリンクを表示する。Wikidataのデータ（CC0）も明記する |
| 6 | 7.2 Wikipediaの代表画像 | 英語版の代表画像には、Commonsにないローカルのフェアユース画像（企業ロゴ・映画ポスターなど）が多い | Commonsにあり、かつextmetadataでライセンスを確認できた画像だけを採用する。それ以外は代替アイコンを表示する |
| 7 | 6.13 PNG出力 | 外部画像を含むcanvasはCORS次第で出力できない | upload.wikimedia.orgのCORS対応を第2段階で確認する。出力できない場合は代替アイコンに差し替えて出力する（要件どおり） |
| 8 | 8.4 REST API | Wikimediaは旧REST API（RESTBase）を段階的に廃止している | 主にAction APIを使う。REST APIは補助として扱い、取得処理を分けておく |
| 9 | 12.6 完成イメージ図 | **作業フォルダに完成イメージ図がありません** | `docs/design/`に配置してください。届くまでは配色の要件（12.2）をもとにデザインします |

## 5. 実現が難しい機能

| 機能 | 難しさ | 対応 |
|---|---|---|
| 売上高・従業員数の比較 | Wikidataに登録されていない企業が多く、基準年もばらばら | 基準年（P585）を付けて表示する。未取得は空欄とし、0として扱わない |
| 年表の紀元前・暦の違い | Wikidataの日付には精度と暦（グレゴリオ暦・ユリウス暦）の情報がある | 独自の日付型で精度と暦を保持し、補完しない |
| 相関図の関係性 | Wikipediaのリンクだけでは関係の種類がわからない | 第2段階は「関連（記事リンク）」として破線で表示し、第3段階でWikidataの関係（実線）を加える |
| 横断検索（S12） | 追加APIのCORS・利用条件が未確認 | 第6段階で調べ、条件を満たさないAPIは採用しない |
| OSMタイルの大量利用 | タイルの利用ポリシー上、大量利用は不可 | 帰属表示を必ず行い、一括取得はしない。将来、利用が増えた場合は別の無料タイルや外部地図リンクを検討する |

## 6. 無料APIの利用条件（要点）

※ 第1段階の開始時に、最新の規約を`docs/api-sources.md`へ出典付きでまとめます。以下は現時点の理解です。

- **Wikimedia API全般**：無料でキーも不要。識別できるUser-Agentを推奨しており、ブラウザからは`Api-User-Agent`ヘッダーを付けられる（CORSの事前確認で許可されるかは第1段階で検証する）。同時通信は控えめにし、`maxlag`や429・`Retry-After`に従う。
- **Wikipedia本文**：CC BY-SA 4.0。表示する際は帰属表示とリンクが必要。
- **Wikidata**：データはCC0。
- **Wikidata Query Service**：1クエリあたり約60秒の時間制限があり、利用者ごとに処理時間の上限がある。同時通信は1件、`LIMIT`を必ず付ける。学術論文データは別のエンドポイントに分割されているが、本サイトのテンプレートには影響しない見込み。
- **Commons画像**：ファイルごとにライセンスが異なるため、extmetadata（`LicenseShortName`、`LicenseUrl`、`Artist`、`AttributionRequired`、`NonFree`など）で1件ずつ判定する。
- **OpenStreetMapタイル**：「© OpenStreetMap contributors」の表示が必須。大量取得・一括保存は禁止。

## 7. 画像取得・ライセンス管理の方法

1. **候補を取得する**：Wikidataの`P18` → Wikipediaの`pageimages` → カテゴリー別アイコンの順。
2. **照合する**：Commonsの`prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=…`で、ファイル情報とサムネイルURLを取得する。
3. **判定する**（`services/commons/licensePolicy.ts`に集約）
   - 許可：Public domain、CC0、CC BY（全バージョン）、CC BY-SA（全バージョン）
   - 拒否：NCまたはNDを含む、`NonFree=true`、Fair use、ライセンス名が空・不明、Commons以外のローカルファイル
   - 判定はライセンス名だけで行わず、`LicenseUrl`や`NonFree`の値も確認する
4. **保持する**：`ImageAsset`（URL、サムネイル、ファイル名、作者、ライセンス名・URL、出典URL、改変の有無＝「改変なし（縮小表示のみ）」、取得日時）。
5. **表示する**：詳細パネルの画像の下に、作者・ライセンス・出典へのリンクを常に表示する。作者名はHTMLのため、タグを取り除いてテキストとして表示する（XSS対策）。
6. **拒否した場合**：画像は表示せず、カテゴリー別アイコンを表示する。

## 8. 現在の開発環境の確認結果

| 項目 | 結果 |
|---|---|
| 作業フォルダ | 空のフォルダ（今回`docs/`を作成） |
| OS | Windows 11 Pro |
| Node.js | v24.20.0 ✅ |
| npm | 11.19.0 ✅（レジストリに接続できる） |
| **Git** | **未インストール** ❌ |
| GitHub CLI（gh） | 未インストール（必須ではない） |
| winget | v1.29 ✅（Gitのインストールに使える） |
| Gitリポジトリ | なし |
| GitHubリポジトリ・アカウント | 未確認 |
| ネットワーク | プロキシ経由。npmとNodeは環境変数`HTTP(S)_PROXY`で通信できる |

**注意（セキュリティ）**：プロキシの認証情報はファイル・ログ・リポジトリに含めない。

## 9. 第1段階の詳細な実装計画

| # | 作業 | 内容 |
|---|---|---|
| 1 | 準備 | Gitのインストール（承認が必要）、`git init`、CLAUDE.mdと各種ドキュメントの作成 |
| 2 | 初期構築 | Vite + React + TS、Tailwind、Router、TanStack Query、Zod、Lucide、ESLint、Vitestの導入 |
| 3 | 共通基盤 | `httpClient`（タイムアウト15秒、同時通信2件、再試行1回、429・Retry-Afterへの対応、`origin=*`の付与）、共通型（`SearchResult`、`Entity`、`ImageAsset`、`SourceReference`、`AppSettings`など） |
| 4 | 設定JSON | 20カテゴリーの定義（色・アイコン・P31の対応表）、おすすめテーマ |
| 5 | レイアウト | ヘッダー、左サイドバー、中央、右詳細パネル（PCは3カラム、スマートフォンは1カラム＋下部パネル） |
| 6 | ホーム（S01） | 検索ボックス、カテゴリー一覧、おすすめテーマ、最近の履歴、お気に入り、ショートカット |
| 7 | 検索 | 入力候補（opensearch、500msの待機）、検索結果（list=search、20件、総件数、さらに読み込み）、日本語版・英語版の切り替え、曖昧さ回避ページへの対応（候補一覧として表示） |
| 8 | 詳細（S03） | 概要（extracts）、読み方は取得できる場合のみ、英語名（言語間リンク）、基本情報（Wikidataの基本項目のみ）、関連記事、Wikipedia・Wikidataへのリンク、取得日時 |
| 9 | 画像 | 第7章の方式で取得・判定し、クレジットを表示する |
| 10 | 設定（S04）・サイト情報（S05） | テーマ、検索言語、履歴保存のオン・オフ、データの一括削除、出典・ライセンス・プライバシーの説明 |
| 11 | ダークモード | OSの設定に合わせる。手動での切り替えも可能 |
| 12 | エラー表示 | 通信失敗、利用制限、データなし、オフラインの各状態を画面内に表示する（サイト全体は止めない） |
| 13 | テスト | 第11節のとおり |
| 14 | 公開 | 第12節のとおり（push・公開は承認後） |

未実装の画面（相関図・年表など）は、メニューに「準備中」と表示します。

## 10. 第1段階の画面構成

**PC：詳細画面（S03）**
```
┌────────────────────────────────────────────────────────────────┐
│ [ロゴ] Wiki Explorer  [ 検索ボックス      🔍 ] ⌂ ☆ 🕘 ⚙ ☾ │ ← ネイビー
├──────────┬──────────────────────────────┬──────────────────────┤
│カテゴリー│ 名称（英語名）  読み方        │ [代表画像]           │
│ 人物     │ [カテゴリーバッジ] [☆登録]    │ 作者 / CC BY-SA 4.0  │
│ 企業…    │ ─────────────                 │ 出典リンク           │
│──────────│ 概要（Wikipediaより）         │──────────────────────│
│関連      │ 本文 CC BY-SA の表示          │ 基本情報             │
│キーワード│ ─────────────                 │  生年月日：…         │
│ #…       │ 関連記事（カード一覧）        │  国籍：未取得        │
│          │ [画像][画像][画像]…           │──────────────────────│
│          │ [相関図で見る（準備中）]      │ Wikipedia / Wikidata │
│          │                               │ 取得日時             │
└──────────┴──────────────────────────────┴──────────────────────┘
```

**スマートフォン**
```
┌──────────────────┐
│☰ Wiki Explorer ☾│
│[検索ボックス   🔍]│
├──────────────────┤
│ [代表画像]        │
│ 名称・バッジ ☆    │
│ 概要              │
│ 関連記事（横スワイプ）│
├──────────────────┤
│ ▲ 詳細情報（下部パネル）│
│ 基本情報・出典    │
└──────────────────┘
```

- **ホーム**：中央に大きな検索ボックス、その下に20カテゴリーのアイコンタイル、おすすめテーマのカード、最近の履歴とお気に入り。
- **検索結果**：左はカテゴリー絞り込みと言語切り替え、中央は結果カード（サムネイル、タイトル、Wikidataの説明文で同名の対象を区別、概要、カテゴリー、情報源）、総件数と「さらに読み込む」。

## 11. 作成予定のファイル構成（第1段階）

```
知的検索サイト/              ← このフォルダをプロジェクトのルートにする（推奨）
├── .github/workflows/deploy.yml
├── docs/
│   ├── requirements.md       ✅ 作成済み
│   ├── initial-report.md     ✅ 作成済み（本書）
│   ├── architecture.md
│   ├── development-plan.md
│   ├── progress.md
│   ├── api-sources.md
│   ├── image-license-policy.md
│   └── design/               ← 完成イメージ図の置き場所
├── public/
│   ├── data/categories.json
│   ├── data/featured-themes.json
│   └── favicon.svg
├── src/
│   ├── main.tsx
│   ├── app/                  App.tsx, router.tsx, providers.tsx
│   ├── components/layout/    Header, Sidebar, DetailPanel, AppShell, BottomSheet
│   ├── components/ui/        Card, Badge, Spinner, ErrorState, EmptyState, CategoryIcon
│   ├── pages/                HomePage, SearchPage, EntityPage, SettingsPage, AboutPage, ComingSoonPage
│   ├── features/search/      SearchBox, SuggestionList, ResultList, useSearch
│   ├── features/entity/      EntitySummary, EntityInfobox, RelatedArticles, ImageCredit
│   ├── features/favorites/   useFavorites（最小限）
│   ├── features/history/     useHistory（最小限）
│   ├── services/http/        httpClient.ts（同時通信数・再試行・429対応）
│   ├── services/wikipedia/   search.ts, page.ts, schemas.ts
│   ├── services/wikidata/    entities.ts, schemas.ts（P31・基本項目のみ）
│   ├── services/commons/     imageinfo.ts, licensePolicy.ts
│   ├── adapters/             wikipediaToSearchResult.ts, toEntity.ts, toImageAsset.ts
│   ├── storage/              localStore.ts
│   ├── types/                models.ts
│   ├── config/               apiConfig.ts, categories.ts
│   ├── utils/                sanitize.ts, date.ts
│   └── styles/index.css
├── tests/
│   ├── unit/                 licensePolicy, adapters, sanitize, httpClient
│   └── e2e/                  search.spec.ts
├── CLAUDE.md, README.md, CHANGELOG.md, .gitignore
├── package.json, tsconfig.json, vite.config.ts, playwright.config.ts
```

## 12. テスト計画（第1段階）

| 種類 | 内容 | ツール |
|---|---|---|
| 単体 | ライセンス判定（PD、CC0、CC BY、BY-SAは許可。NC、ND、Fair use、不明、NonFreeは拒否） | Vitest |
| 単体 | APIレスポンス→共通型への変換、Zodによる不正データの拒否 | Vitest |
| 単体 | httpClient：タイムアウト、429とRetry-After、再試行1回、同時通信数の上限 | Vitest（fetchをモック） |
| 単体 | HTMLの除去（作者名・概要文） | Vitest |
| E2E | 日本語・英語の検索、入力候補、結果から詳細への遷移、画像とクレジットの表示、画像なしのときのアイコン、再読み込み | Playwright（Edge） |
| 異常系 | 通信失敗・429・データなし（ネットワークをモックして再現） | Playwright |
| 表示 | 360px、768px、1280px幅のスクリーンショットでデザインを確認 | Playwright |
| 公開環境 | GitHub Pages上で検索、画像表示、再読み込み、スマートフォン表示を確認 | 手動＋Playwright |

テストの結果は、実際に実行したものだけを報告します。

## 13. GitHub Pagesへの公開方法

1. GitHubにリポジトリ`wiki-explorer`を作成する（ご本人の作業、または手順をご案内します）。
2. `vite.config.ts`で`base: '/wiki-explorer/'`を設定する。
3. `.github/workflows/deploy.yml`：mainへのpushをきっかけに`npm ci` → lint → `vitest run` → `vite build` → `actions/upload-pages-artifact` → `actions/deploy-pages`の順に実行する。ビルドやテストが失敗した場合は公開しない。
4. リポジトリの「Settings → Pages → Source」を「GitHub Actions」に設定する。
5. 公開URL：`https://<ユーザー名>.github.io/wiki-explorer/`で動作を確認する。

---

## 承認をお願いしたい事項

1. **本計画で第1段階を開始してよいか**（第4節の提案1〜4を含む）
2. **Gitのインストール**（`winget install Git.Git`）を実行してよいか
3. **プロジェクトのルート**：このフォルダ（`知的検索サイト`）を直接ルートにする（推奨）か、`wiki-explorer`というサブフォルダを作るか
4. **GitHubのアカウント名**と、リポジトリ名を`wiki-explorer`で確定してよいか
5. **完成イメージ図**を`docs/design/`に配置していただけるか
6. **年表ライブラリ**：第4段階でvis-timelineと自作SVGを比較してから決めることに同意いただけるか
