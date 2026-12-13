// アプリ全体で使う共通データモデル。
// API ごとの生データは adapters/ でこの形式に変換してから画面に渡す。

export type WikiLang = 'ja' | 'en'

export type CategoryId =
  | 'person' | 'organization' | 'country' | 'place' | 'history' | 'politics'
  | 'science' | 'medicine' | 'nature' | 'space' | 'art' | 'music' | 'film'
  | 'anime' | 'game' | 'book' | 'sports' | 'architecture' | 'religion' | 'other'

export type SourceName = 'wikipedia-ja' | 'wikipedia-en' | 'wikidata' | 'commons' | 'worldbank' | 'openlibrary' | 'openalex'

/** ウィキデータに登録された外部の識別子（他の情報源と確実に対応づけるため。名前で推測しない） */
export interface ExternalIds {
  /** ISO 3166-1 alpha-3（P298）。世界銀行の国コード */
  iso3?: string
  /** Open Library ID（P648。OL…A=著者、OL…W=作品、OL…M=版） */
  openLibrary: string[]
}

/** 出典情報 */
export interface SourceReference {
  source: SourceName
  /** 出典ページの URL */
  url: string
  /** 表示用の名称（例: 日本語版ウィキペディア「富士山」） */
  label: string
  /** 本文・データのライセンス（例: CC BY-SA 4.0） */
  license?: string
  licenseUrl?: string
  /** 取得日時（ISO 8601） */
  fetchedAt: string
}

export type LicenseKind = 'public-domain' | 'cc0' | 'cc-by' | 'cc-by-sa'

/** ライセンス確認済みの画像。確認できなかった画像はこの型にならない。 */
export interface ImageAsset {
  /** Commons のファイル名（File: を除く） */
  fileName: string
  url: string
  thumbUrl: string
  thumbWidth?: number
  thumbHeight?: number
  /** 作者・撮影者（HTML を除去したテキスト）。不明なら undefined */
  artist?: string
  /** 出典・クレジット表記（HTML を除去したテキスト） */
  credit?: string
  licenseKind: LicenseKind
  licenseName: string
  licenseUrl?: string
  /** Commons のファイル説明ページ */
  sourceUrl: string
  /** 本サイトでの改変の有無（縮小表示のみ） */
  modified: false
  attributionRequired: boolean
  fetchedAt: string
}

/** 検索結果 1 件 */
export interface SearchResult {
  /** 共通識別子: QID があれば QID、なければ "wikipedia-ja:タイトル" */
  id: string
  lang: WikiLang
  title: string
  qid?: string
  /** 短い説明（Wikidata の説明文など。同名の対象の区別に使う） */
  description?: string
  /** 概要（冒頭の文） */
  extract?: string
  /** 代表画像のファイル名（ライセンス確認前） */
  pageImage?: string
  isDisambiguation: boolean
  source: SourceName
}

/** Wikidata の時刻値を精度付きで保持する。精度より細かい値は補完しない。 */
export interface WikiTime {
  /** 年（紀元前は負数。紀元前1年 = -1） */
  year: number
  month?: number
  day?: number
  /** Wikidata の精度: 11=日, 10=月, 9=年, 8=10年, 7=世紀, 6=千年紀 */
  precision: number
  /**
   * 表示している値の暦。ユリウス暦の日付（日までの精度）はグレゴリオ暦に換算して 'gregorian' にし、
   * 元の値を julianOriginal に残す。月・年までの精度のユリウス暦の値は換算できないため 'julian' のまま。
   */
  calendar: 'gregorian' | 'julian'
  /** ユリウス暦から換算した場合の、登録されていた元の値 */
  julianOriginal?: { year: number; month: number; day: number }
}

export type PropertyValue =
  | { type: 'entity'; qid: string; label?: string }
  | { type: 'time'; time: WikiTime }
  | { type: 'quantity'; amount: number; unitQid?: string; unitLabel?: string }
  | { type: 'string'; value: string }
  | { type: 'url'; value: string }
  /** globe: 天体の QID（地球は Q2。未指定なら地球として扱う） */
  | { type: 'coordinate'; lat: number; lon: number; globe?: string }
  | { type: 'monolingual'; value: string; lang: string }

/** 属性情報（Wikidata の文 1 つ分） */
export interface EntityProperty {
  pid: string
  /** 表示名（例: 生年月日） */
  label: string
  value: PropertyValue
  /** 時点（P585）などの限定情報 */
  pointInTime?: WikiTime
  rank: 'preferred' | 'normal'
}

/** ウィキペディア本文の節（取得した文をそのまま保持する） */
export interface ArticleSection {
  heading: string
  /** 2 = 大見出し, 3 以上 = 小見出し */
  level: number
  paragraphs: string[]
}

/** ウィキペディア本文（冒頭の段落と、参照情報を除いた節） */
export interface ArticleText {
  intro: string[]
  sections: ArticleSection[]
}

/** 人物・企業・場所などの詳細 */
export interface Entity {
  id: string
  lang: WikiLang
  title: string
  qid?: string
  description?: string
  /** 冒頭部分 */
  extract?: string
  /** 本文（概要を詳しく表示するため） */
  article?: ArticleText
  /** 読み方（Wikidata P1814 など。なければ undefined） */
  reading?: string
  /** もう一方の言語での名称（ja ページなら英語名、en ページなら日本語名） */
  otherLangTitle?: string
  /** 未判定（判定中・判定失敗）なら undefined。推測では埋めない */
  category?: CategoryId
  image?: ImageAsset
  properties: EntityProperty[]
  wikipediaUrl: string
  wikidataUrl?: string
  isDisambiguation: boolean
  sources: SourceReference[]
  /** 他の情報源の識別子（ウィキデータの項目がなければ undefined） */
  externalIds?: ExternalIds
  fetchedAt: string
}

/** 関係の出典（ウィキデータの文に付いた参照） */
export interface RelationSource {
  /** 出典となった資料（P248）の QID と名称 */
  statedIn?: { qid: string; label?: string }
  /** 参照 URL（P854） */
  url?: string
  /** 移入元（P143。ウィキペディアからの転記など） */
  importedFrom?: { qid: string; label?: string }
  /** 閲覧日（P813） */
  retrieved?: WikiTime
}

/**
 * ウィキデータの構造化された関係（要件 6.4: プロパティ・方向・限定情報・出典・ランクを保持）。
 * subject の pid が object である、という 1 つの文を表す。
 */
export interface Relation {
  /** 文の ID（ウィキデータ上で確認するためのリンクに使う） */
  statementId?: string
  subject: string
  pid: string
  object: string
  rank: 'preferred' | 'normal'
  start?: WikiTime
  end?: WikiTime
  pointInTime?: WikiTime
  /** 出典。取得できなかった場合（逆向きの関係など）は undefined で、件数だけ referenceCount に入る */
  sources?: RelationSource[]
  referenceCount: number
}

/** 関係の相手の項目 */
export interface RelatedItem {
  qid: string
  label?: string
  description?: string
  /** 表示中の言語のウィキペディア記事名。記事がなければ undefined */
  title?: string
}

/** 画面表示用の関係（基準の項目から見た向きを含む） */
export interface RelationView {
  relation: Relation
  /** out: 基準の項目が主語（例: 織田信長の父）、in: 基準の項目が目的語 */
  direction: 'out' | 'in'
  /** 向きに応じた表示名（out なら label、in なら inverse） */
  label: string
  group: string
  other: RelatedItem
}

/** 相関図の関係線の情報源（要件 6.4: Wikidata=実線, Wikipedia=破線, 利用者作成=点線） */
export type GraphEdgeKind = 'wikidata' | 'wikipedia' | 'user'

/**
 * Wikipedia 由来の関係の種類。いずれも記事どうしのリンク・類似であり、
 * 親子・取引などの確定した関係を意味しない。
 */
export type WikipediaRelation = 'mutual-link' | 'link' | 'backlink' | 'similar'

/** 相関図のノード */
export interface GraphNode {
  /** "ja:タイトル"。表示中の言語の記事がない Wikidata の項目は "wd:Q123" */
  id: string
  lang: WikiLang
  /** 記事名（記事がない場合は Wikidata の名称） */
  title: string
  /** 表示中の言語のウィキペディア記事がない */
  noArticle?: boolean
  qid?: string
  description?: string
  extract?: string
  pageImage?: string
  /** ウィキデータの画像（P18）のファイル名（ライセンス確認前） */
  p18?: string
  /** 未判定なら undefined */
  category?: CategoryId
  image?: ImageAsset
  /** 中心からの階層（中心 = 0） */
  depth: number
  isRoot: boolean
  expanded: boolean
  hidden: boolean
}

/** 相関図の関係線 */
export interface GraphEdge {
  id: string
  /** Wikidata の関係では主語、Wikipedia の関係では展開元 */
  source: string
  target: string
  kind: GraphEdgeKind
  /** Wikipedia 由来の関係の種類（kind = 'wikipedia' のとき） */
  relation?: WikipediaRelation
  /** Wikidata の関係（kind = 'wikidata' のとき） */
  wikidata?: Relation
  /** Wikidata の関係のグループ（家族・所属など） */
  group?: string
  /** 線に表示する名前（Wikidata は主語から見た名前） */
  label: string
}

export interface Favorite {
  /** "ja:タイトル" 形式 */
  key: string
  lang: WikiLang
  title: string
  qid?: string
  description?: string
  category: CategoryId
  addedAt: string
  /** 利用者のメモ（公開データではない） */
  memo?: string
}

export interface SearchHistory {
  query: string
  lang: WikiLang
  searchedAt: string
}

export type ThemeSetting = 'system' | 'light' | 'dark'

export interface AppSettings {
  theme: ThemeSetting
  searchLang: WikiLang
  historyEnabled: boolean
}
