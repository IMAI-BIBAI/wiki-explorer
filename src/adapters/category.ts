import { CATEGORIES, CATEGORY_OVERRIDES } from '../config/categories'
import type { CategoryId } from '../types/models'

/**
 * 分類の階層（[直接の分類, 1 階層上, 2 階層上]）からカテゴリーを決める。
 * 近い階層での一致を優先し、同じ階層では categories.json の並び順で決める。
 * どれにも一致しなければ「その他」。推測で別カテゴリーに振り分けない。
 */
export function classifyCategory(levels: Set<string>[] | undefined): CategoryId {
  if (!levels) return 'other'
  for (const q of levels[0] ?? []) {
    const o = CATEGORY_OVERRIDES[q]
    if (o) return o
  }
  for (const level of levels) {
    for (const cat of CATEGORIES) {
      if (cat.classes.some((q) => level.has(q))) return cat.id
    }
  }
  return 'other'
}
