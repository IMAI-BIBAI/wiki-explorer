import { useState } from 'react'
import type { CategoryId, ImageAsset } from '../../types/models'
import { CategoryIcon } from './CategoryIcon'

/**
 * ライセンス確認済みの画像を表示する。画像がない・読み込めない場合はカテゴリーのアイコンを表示する。
 * category が未確定（読み込み中）のときは骨組みを表示する。
 */
export function Thumb({
  image, category, alt, size, className = '', rounded = 'rounded-lg',
}: {
  image?: ImageAsset
  category?: CategoryId
  alt: string
  size: number
  className?: string
  rounded?: string
}) {
  const [failed, setFailed] = useState(false)
  if (image && !failed) {
    return (
      <img
        src={image.thumbUrl}
        alt={alt}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="strict-origin-when-cross-origin"
        onError={() => setFailed(true)}
        className={`shrink-0 bg-slate-100 object-cover dark:bg-white/5 ${rounded} ${className}`}
        style={{ width: size, height: size }}
      />
    )
  }
  if (!category) {
    return <span className={`skeleton block shrink-0 ${rounded} ${className}`} style={{ width: size, height: size }} aria-hidden="true" />
  }
  return <CategoryIcon id={category} size={size} className={`${rounded} ${className}`} />
}
