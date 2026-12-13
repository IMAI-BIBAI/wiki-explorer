import { ExternalLink, ImageOff } from 'lucide-react'
import { useState } from 'react'
import { CategoryIcon } from '../../components/ui/CategoryIcon'
import type { CategoryId, ImageAsset } from '../../types/models'

/** 代表画像と著作権表示（要件 7.5）。画像がなければカテゴリーのアイコンと理由を表示する */
export function EntityImage({ image, category, alt, rejectedReason }: {
  image?: ImageAsset
  category: CategoryId
  alt: string
  rejectedReason?: string
}) {
  const [failed, setFailed] = useState(false)

  if (!image || failed) {
    return (
      <div className="flex flex-col items-center gap-2 bg-slate-50 px-4 py-8 text-center dark:bg-white/[0.03]">
        <CategoryIcon id={category} size={88} className="!rounded-2xl" />
        <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <ImageOff size={13} aria-hidden="true" />
          {failed ? '画像を読み込めませんでした' : rejectedReason ? 'ライセンスを確認できる画像がないため表示していません' : '利用できる画像がありません'}
        </p>
        {rejectedReason && !failed && <p className="text-[11px] text-slate-500 dark:text-slate-400">理由：{rejectedReason}</p>}
      </div>
    )
  }

  return (
    <figure>
      <div className="flex justify-center bg-slate-50 dark:bg-white/[0.03]">
        <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className="block w-full" title="ウィキメディア・コモンズで画像の詳細を見る">
          <img
            src={image.thumbUrl}
            alt={alt}
            decoding="async"
            onError={() => setFailed(true)}
            referrerPolicy="strict-origin-when-cross-origin"
            width={image.thumbWidth}
            height={image.thumbHeight}
            className="mx-auto h-auto max-h-[340px] w-auto max-w-full object-contain"
          />
        </a>
      </div>
      <figcaption className="space-y-0.5 border-t border-slate-100 px-4 py-2.5 text-[12px] leading-relaxed text-slate-500 dark:border-white/5 dark:text-slate-400">
        <p><span className="font-bold text-slate-600 dark:text-slate-300">作者：</span>{image.artist ?? '不明（出典ページを参照）'}</p>
        <p>
          <span className="font-bold text-slate-600 dark:text-slate-300">ライセンス：</span>
          {image.licenseUrl
            ? <a className="link" href={image.licenseUrl} target="_blank" rel="noopener noreferrer">{image.licenseName}</a>
            : image.licenseName}
          <span className="ml-1.5">・改変なし（縮小表示）</span>
        </p>
        <p>
          <span className="font-bold text-slate-600 dark:text-slate-300">出典：</span>
          <a className="link inline-flex items-center gap-0.5" href={image.sourceUrl} target="_blank" rel="noopener noreferrer">
            ウィキメディア・コモンズ <ExternalLink size={11} aria-hidden="true" />
          </a>
        </p>
      </figcaption>
    </figure>
  )
}
