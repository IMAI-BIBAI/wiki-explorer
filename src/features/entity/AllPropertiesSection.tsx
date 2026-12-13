import { ListTree } from 'lucide-react'
import { useState } from 'react'
import { ErrorState, SkeletonLines } from '../../components/ui/States'
import { useAllProperties } from '../../hooks/queries'
import { wikidataUrl } from '../../services/wikidata/wikidata'
import type { WikiLang } from '../../types/models'
import { PropertyValueView } from './PropertyValueView'

/** ウィキデータのすべての属性（詳細属性表示）。開いたときだけ取得する */
export function AllPropertiesSection({ qid, lang }: { qid?: string; lang: WikiLang }) {
  const [open, setOpen] = useState(false)
  const q = useAllProperties(qid, open)
  if (!qid) return null
  return (
    <section className="panel p-4 sm:p-5">
      <details onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="flex cursor-pointer items-center gap-2 text-lg font-bold">
          <ListTree size={18} className="text-brand-600" aria-hidden="true" /> 詳細な属性（ウィキデータ）
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">クリックで表示</span>
        </summary>
        <div className="mt-3">
          {q.isPending && <SkeletonLines lines={6} />}
          {q.isError && <ErrorState compact error={q.error} onRetry={() => q.refetch()} />}
          {q.data === null && <p className="text-sm text-slate-500">ウィキデータの項目を取得できませんでした。</p>}
          {q.data && (
            <>
              {q.data.groups.length === 0 ? (
                <p className="text-sm text-slate-500">表示できる属性はありません。</p>
              ) : (
                <dl className="divide-y divide-slate-100 text-sm dark:divide-white/5">
                  {q.data.groups.map((g) => (
                    <div key={g.pid} className="grid gap-1 py-1.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-3">
                      <dt className="text-slate-500 dark:text-slate-400">
                        {g.label ?? '名称未取得'} <span className="text-[11px] text-slate-500 dark:text-slate-400">{g.pid}</span>
                      </dt>
                      <dd className="min-w-0 break-words">
                        <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
                          {g.values.map((p, i) => <li key={i}><PropertyValueView prop={p} lang={lang} /></li>)}
                          {g.omitted > 0 && <li className="text-xs text-slate-500 dark:text-slate-400">ほか {g.omitted} 件</li>}
                        </ul>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                人物・組織などの関係は「関係（ウィキデータ）」に表示しています。
                {q.data.externalIdCount > 0 && <>外部データベースの識別子 {q.data.externalIdCount} 種類は省略しています。</>}
                すべての情報は<a className="link" href={wikidataUrl(qid)} target="_blank" rel="noopener noreferrer">ウィキデータ {qid}</a>（CC0）で確認できます。
              </p>
            </>
          )}
        </div>
      </details>
    </section>
  )
}
