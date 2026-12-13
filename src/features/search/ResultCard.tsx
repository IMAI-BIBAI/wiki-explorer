import { BookMarked, ExternalLink } from 'lucide-react'
import { Link } from 'react-router'
import { entityPath } from '../../app/paths'
import { CategoryBadge } from '../../components/ui/CategoryIcon'
import { Thumb } from '../../components/ui/Thumb'
import type { CategoryId, ImageAsset, SearchResult } from '../../types/models'
import { wikipediaPageUrl } from '../../services/wikipedia/wikipedia'

export function ResultCard({
  result, category, icon, image, selected, onSelect,
}: {
  result: SearchResult
  category?: CategoryId
  /** 画像がないときのアイコン */
  icon?: CategoryId
  image?: ImageAsset
  selected?: boolean
  onSelect?: () => void
}) {
  return (
    <article
      className={`panel group relative flex gap-3.5 overflow-hidden p-3.5 transition-all hover:border-brand-500 hover:shadow-lg hover:shadow-brand-600/10 sm:p-4 ${selected ? '!border-brand-500 bg-brand-50 shadow-lg shadow-brand-600/15 ring-2 ring-brand-500 dark:!bg-brand-600/15' : ''}`}
      onMouseEnter={onSelect}
    >
      {selected && <span className="absolute inset-y-0 left-0 w-1.5 bg-brand-600" aria-hidden="true" />}
      <Thumb image={image} category={icon ?? category} alt="" size={76} className="sm:!h-[88px] sm:!w-[88px]" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-[17px] font-bold leading-snug">
            <Link
              to={entityPath(result.lang, result.title)}
              className="text-brand-700 after:absolute after:inset-0 hover:underline dark:text-blue-300"
              onFocus={onSelect}
            >
              {result.title}
            </Link>
          </h3>
          {category && <CategoryBadge id={category} />}
          {result.isDisambiguation && (
            <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">
              <BookMarked size={12} aria-hidden="true" /> 曖昧さ回避
            </span>
          )}
        </div>
        {result.description && <p className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-300">{result.description}</p>}
        {result.extract && <p className="mt-1 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">{result.extract}</p>}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 [&>*]:whitespace-nowrap">
          <span><span className="hidden sm:inline">出典：</span>{result.lang === 'ja' ? '日本語版' : '英語版'}ウィキペディア</span>
          <a
            href={wikipediaPageUrl(result.lang, result.title)}
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-10 inline-flex items-center gap-0.5 hover:text-brand-600"
            aria-label={`${result.title} をウィキペディアで開く（新しいタブ）`}
          >
            記事 <ExternalLink size={11} aria-hidden="true" />
          </a>
          {result.qid && <span>{result.qid}</span>}
        </p>
      </div>
    </article>
  )
}

export function ResultCardSkeleton() {
  return (
    <div className="panel flex gap-3.5 p-4" aria-hidden="true">
      <div className="skeleton h-[76px] w-[76px] shrink-0 rounded-lg" />
      <div className="flex-1 space-y-2 pt-1">
        <div className="skeleton h-4 w-1/3 rounded" />
        <div className="skeleton h-3 w-1/2 rounded" />
        <div className="skeleton h-3 w-full rounded" />
      </div>
    </div>
  )
}
