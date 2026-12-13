// 情報源の一覧（要件 4.2・第6段階）。取得元の表示・ライセンス・出典の表記をここに集約する。
// 採用の条件：無料・CORS 対応・秘密 API キー不要・利用条件を満たすこと（docs/progress.md の第6段階に調査結果）。

export type SourceId = 'wikipedia' | 'wikidata' | 'openlibrary' | 'openalex' | 'worldbank'

export interface SourceDef {
  id: SourceId
  /** 画面に出す名称 */
  label: string
  /** 何のデータか */
  content: string
  homepage: string
  license: string
  licenseUrl?: string
  /** 出典の表記（画面の下などに表示する） */
  attribution: string
  /** バッジの色（Tailwind のクラス） */
  badge: string
}

export const SOURCES: Record<SourceId, SourceDef> = {
  wikipedia: {
    id: 'wikipedia', label: 'ウィキペディア', content: '百科事典の記事', homepage: 'https://ja.wikipedia.org/',
    license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ja',
    attribution: '出典：ウィキペディア（CC BY-SA 4.0）',
    badge: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200',
  },
  wikidata: {
    id: 'wikidata', label: 'ウィキデータ', content: '構造化された知識データ', homepage: 'https://www.wikidata.org/',
    license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ja',
    attribution: '出典：ウィキデータ（CC0）',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
  },
  openlibrary: {
    id: 'openlibrary', label: 'Open Library', content: '世界の書籍（インターネット・アーカイブ）', homepage: 'https://openlibrary.org/',
    license: '新たな権利の主張なし（インターネット・アーカイブ）', licenseUrl: 'https://openlibrary.org/developers/licensing',
    attribution: '書籍の情報：Open Library（インターネット・アーカイブ）',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  },
  openalex: {
    id: 'openalex', label: 'OpenAlex', content: '学術論文', homepage: 'https://openalex.org/',
    license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ja',
    attribution: '論文の情報：OpenAlex（openalex.org、CC0）',
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200',
  },
  worldbank: {
    id: 'worldbank', label: '世界銀行', content: '世界各国の統計（世界開発指標）', homepage: 'https://data.worldbank.org/',
    license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.ja',
    attribution: '出典：世界銀行 World Development Indicators（CC BY 4.0）。単位の表記をそろえ、日本語の項目名を付けて表示しています',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200',
  },
}

export const SOURCE_ENDPOINTS = {
  openLibrary: 'https://openlibrary.org',
  openAlex: 'https://api.openalex.org',
  worldBank: 'https://api.worldbank.org/v2',
} as const

/** API を使わず、検索リンクだけを置く情報源（国立国会図書館サーチ：同時アクセスの制限が厳しいため API は使わない） */
export const ndlSearchUrl = (q: string) => `https://ndlsearch.ndl.go.jp/search?cs=bib&keyword=${encodeURIComponent(q)}`
