import { Link } from 'react-router'
import { entityPath } from '../../app/paths'
import { ErrorState } from '../../components/ui/States'
import { Thumb } from '../../components/ui/Thumb'
import { useEnrichment, useRelated } from '../../hooks/queries'
import type { WikiLang } from '../../types/models'

/** 関連記事（ウィキペディアの類似記事検索の結果。確定した関係ではない） */
export function RelatedArticles({ lang, title }: { lang: WikiLang; title: string }) {
  const related = useRelated(lang, title)
  const items = related.data ?? []
  const enrich = useEnrichment(items)

  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="related-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="related-h" className="text-lg font-bold">関連記事</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">ウィキペディアの記事内容が近いものを表示しています（関係の種類は示しません）</p>
      </div>
      {related.isPending && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex gap-2.5 rounded-lg border border-slate-100 p-2.5 dark:border-white/5">
              <div className="skeleton h-14 w-14 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-1.5 pt-1"><div className="skeleton h-3 w-3/4 rounded" /><div className="skeleton h-2.5 w-1/2 rounded" /></div>
            </li>
          ))}
        </ul>
      )}
      {related.isError && <ErrorState compact error={related.error} onRetry={() => related.refetch()} />}
      {related.isSuccess && items.length === 0 && <p className="text-sm text-slate-500">関連記事は見つかりませんでした。</p>}
      {items.length > 0 && (
        <ul className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:grid-cols-3 2xl:grid-cols-4">
          {items.map((r) => (
            <li key={r.id}>
              <Link
                to={entityPath(r.lang, r.title)}
                className="flex h-full items-center gap-2.5 rounded-lg border border-slate-200 p-2.5 transition-all hover:-translate-y-0.5 hover:border-brand-500 hover:bg-brand-50 hover:shadow-md hover:shadow-brand-600/15 dark:border-white/10 dark:hover:bg-brand-600/15"
              >
                <Thumb image={enrich.imageOf(r)} category={enrich.iconOf(r)} alt="" size={56} />
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm font-bold leading-snug">{r.title}</span>
                  {r.description && <span className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">{r.description}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
