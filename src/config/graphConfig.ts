// 相関図の表示上限（要件 6.4 の初期設定）。実際の動作速度に応じて調整する。
export const GRAPH_CONFIG = {
  initialNodes: 20,
  expandCount: 20,
  /** 選べる展開件数 */
  expandCountOptions: [10, 20, 30] as const,
  initialDepth: 1,
  maxDepth: 3,
  maxNodesDesktop: 200,
  maxNodesMobile: 80,
  /** 1 回の展開でウィキデータの関係に割り当てる割合（残りはウィキペディアの関連記事） */
  wikidataShare: 0.6,
  /** 他の項目からの関係（Query Service）の取得上限 */
  incomingLimit: 80,
  /** スマートフォンとみなす画面幅 */
  mobileQuery: '(max-width: 767px)',
} as const

/** Wikipedia 由来の関係の表示名と説明 */
export const RELATION_LABELS = {
  'mutual-link': { label: '相互リンク', description: '互いの記事本文がリンクしている' },
  link: { label: '記事内リンク', description: '展開元の記事からリンクしている' },
  backlink: { label: '被リンク', description: '相手の記事から展開元へリンクしている' },
  similar: { label: '類似記事', description: '記事の内容が近い（リンクはない）' },
} as const
