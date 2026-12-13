// 地図の設定（要件 6.7）。タイルの提供元を変えるときはここだけを書き換える。
//
// OpenStreetMap の標準タイルの利用規約（https://operations.osmfoundation.org/policies/tiles/）:
// - 著作権表示（© OpenStreetMap contributors）を地図上に表示する
// - タイルの先読み・一括ダウンロード・オフライン用の保存をしない
// - アクセスが大きく増えた場合は、ほかの提供元への切り替えを検討する
export const MAP_CONFIG = {
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  /** 地図右下に表示する著作権表示（本サイトで固定の文字列。外部の値は入れない） */
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  maxZoom: 19,
  /** 地点が 1 つのときの拡大率 */
  singlePointZoom: 9,
  /** 複数地点を全部表示するときの拡大率の上限 */
  fitMaxZoom: 12,
} as const
