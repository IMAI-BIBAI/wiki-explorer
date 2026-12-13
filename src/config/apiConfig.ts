// アプリ独自の通信設定（要件 8.6）。API 提供元の公式上限ではない。
export const API_CONFIG = {
  /** 検索候補の入力待機時間 */
  suggestDebounceMs: 500,
  /** 検索候補を出す最小文字数（Enter による検索は 1 文字から可） */
  suggestMinChars: 2,
  searchLimit: 20,
  relatedLimit: 12,
  /** 通常 API の同時通信数 */
  maxConcurrent: 2,
  /** SPARQL の同時通信数 */
  maxConcurrentSparql: 1,
  timeoutMs: 15_000,
  sparqlTimeoutMs: 30_000,
  /** 一時的な通信エラーの再試行回数 */
  retries: 1,
  /** Retry-After の待機上限（これを超える指示なら再試行せずエラーにする） */
  maxRetryAfterMs: 20_000,
  /** キャッシュ保持期間 */
  cacheMs: 24 * 60 * 60 * 1000,
  thumbWidth: 320,
  /** Wikimedia へ送る識別用ヘッダー（ブラウザは User-Agent を変更できないため Api-User-Agent を使う） */
  apiUserAgent: 'WikiExplorer/0.1 (static site; https://github.com/IMAI-BIBAI/wiki-explorer)',
  /** Api-User-Agent を付ける宛先（ウィキメディアのみ。他のサイトでは独自ヘッダーが CORS の事前確認を招くため付けない） */
  wikimediaHosts: /(^|\.)(wikipedia|wikidata|wikimedia)\.org$/,
  /** 宛先ごとの最小間隔（提供元の利用条件。Open Library は 1 秒に 1 回まで） */
  hostMinIntervalMs: { 'openlibrary.org': 1000 } as Record<string, number>,
} as const

export const ENDPOINTS = {
  wikipedia: (lang: 'ja' | 'en') => `https://${lang}.wikipedia.org/w/api.php`,
  wikidata: 'https://www.wikidata.org/w/api.php',
  sparql: 'https://query.wikidata.org/sparql',
  commons: 'https://commons.wikimedia.org/w/api.php',
} as const
