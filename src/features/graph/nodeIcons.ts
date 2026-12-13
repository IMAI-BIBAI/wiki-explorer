import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { categoryIcon } from '../../components/ui/CategoryIcon'
import type { CategoryId } from '../../types/models'

const cache = new Map<string, string>()

/**
 * カテゴリーのアイコン（Lucide）を白線の SVG データ URI にする。
 * 画像がないノードの代替表示に使う（要件 7.6）。背景色はノード側で付ける。
 */
export function categoryIconDataUri(id: CategoryId | undefined): string {
  const key = id ?? '__unknown'
  const hit = cache.get(key)
  if (hit) return hit
  // 描画中の React ツリーとは独立に、文字列として SVG を生成する
  const Icon = categoryIcon(id ?? 'other')
  let markup = renderToStaticMarkup(createElement(Icon, { size: 24, color: '#ffffff', strokeWidth: 2 }))
  if (!markup.includes('xmlns=')) markup = markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  cache.set(key, uri)
  return uri
}
