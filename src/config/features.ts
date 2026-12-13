import { CalendarRange, GitCompareArrows, Layers, Map, Network, PenTool, Search, SlidersHorizontal, Trophy, type LucideIcon } from 'lucide-react'

export interface FeatureDef {
  id: string
  label: string
  description: string
  icon: LucideIcon
  /** 実装予定の段階。0 は実装済み */
  stage: number
  to?: string
}

/** 主要機能。未実装の機能は「準備中」と明示する（要件 11 章） */
export const FEATURES: FeatureDef[] = [
  { id: 'search', label: 'キーワード検索', description: '日本語・英語のウィキペディアを検索', icon: Search, stage: 0, to: '/search' },
  { id: 'graph', label: '相関図', description: 'つながりを図で表示（例：織田信長）。詳細画面からも開けます', icon: Network, stage: 0, to: '/graph/ja/' + encodeURIComponent('織田信長') },
  { id: 'query', label: '条件検索', description: '出身地・設立年などの条件で探す（ウィキデータ）', icon: SlidersHorizontal, stage: 0, to: '/query' },
  { id: 'timeline', label: '年表', description: '出来事を時系列で並べる（例：徳川家康）。詳細画面からも開けます', icon: CalendarRange, stage: 0, to: '/timeline/ja/' + encodeURIComponent('徳川家康') },
  { id: 'map', label: '地図', description: '関連する場所を地図上に表示（例：葛飾北斎）。詳細画面からも開けます', icon: Map, stage: 0, to: '/map/ja/' + encodeURIComponent('葛飾北斎') },
  { id: 'compare', label: '比較', description: '2〜5件の対象を表とグラフで比べる。詳細画面の「比較に追加」からも', icon: GitCompareArrows, stage: 0, to: '/compare' },
  { id: 'ranking', label: 'ランキング', description: '国別・都道府県別の人口・面積などを順に並べる', icon: Trophy, stage: 0, to: '/ranking' },
  { id: 'sources', label: '横断検索', description: 'ウィキペディア・ウィキデータ・書籍・論文をまとめて検索', icon: Layers, stage: 0, to: '/sources' },
  { id: 'knowledge-map', label: '知識マップ', description: '項目・メモ・関係線を自由に配置して、自分だけの関係図を作成・保存', icon: PenTool, stage: 0, to: '/knowledge-maps' },
]
