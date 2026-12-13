import { BookOpen, ExternalLink, Globe2, Layers } from 'lucide-react'
import { Link } from 'react-router'
import { unifiedQuantity } from '../../adapters/compare'
import { openLibraryKind } from '../../adapters/externalIds'
import { wbPropOf } from '../../adapters/worldbank'
import { comparePath, sourcesPath } from '../../app/paths'
import { SourceBadge } from '../../components/ui/SourceBadge'
import { ErrorState, SkeletonLines } from '../../components/ui/States'
import { SOURCES } from '../../config/sources'
import { formatAmount } from '../charts/configs'
import { useOpenLibraryBooks, useWorldBankCountry } from '../../hooks/queries'
import { MAX_OL_IDS, openLibraryIdUrl } from '../../services/openlibrary/openlibrary'
import { worldBankCountryUrl, worldBankIndicatorUrl } from '../../services/worldbank/worldbank'
import type { Entity } from '../../types/models'
import { formatFetchedAt } from '../../utils/date'

// 詳細画面の、ウィキペディア・ウィキデータ以外の情報源のまとまり（第6段階）。
// 対応づけはウィキデータに登録された識別子（国コード P298・Open Library ID P648）だけで行う。

/** 世界銀行の統計（国の項目） */
export function WorldBankSection({ entity: e }: { entity: Entity }) {
  const iso3 = e.externalIds?.iso3
  const q = useWorldBankCountry(iso3)
  if (!iso3) return null
  // 世界銀行に国コードがない（台湾など）場合は何も出さない
  if (q.data && q.data.stats.every((s) => !s.latest)) return null
  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="wb-h">
      <h2 id="wb-h" className="mb-1 flex flex-wrap items-center gap-2 text-lg font-bold">
        <Globe2 size={18} className="text-brand-600" aria-hidden="true" /> 世界銀行の統計 <SourceBadge source="worldbank" />
      </h2>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">ウィキデータに登録された国コード（{iso3}）で世界銀行のデータと対応づけています。各指標の最新の年の値です。</p>
      {q.isPending && <><SkeletonLines lines={4} /><p className="mt-2 text-xs text-slate-500 dark:text-slate-400" role="status">世界銀行から取得しています（初回は20秒ほどかかることがあります）…</p></>}
      {q.isError && <ErrorState compact error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <>
          <dl className="grid gap-2 sm:grid-cols-2">
            {q.data.stats.map((s) => {
              const u = s.latest ? unifiedQuantity(wbPropOf(s.indicator), s.latest) : undefined
              return (
                <div key={s.indicator.id} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-white/[0.03]">
                  <dt className="text-xs text-slate-500 dark:text-slate-400">
                    <a className="hover:underline" href={worldBankIndicatorUrl(s.indicator.id)} target="_blank" rel="noopener noreferrer" title={s.indicator.definition}>{s.indicator.label}</a>
                  </dt>
                  <dd>
                    {u ? <span className="text-base font-bold tabular-nums">{formatAmount(u.amount, u.unit)}</span> : <span className="text-slate-500 dark:text-slate-400">未取得</span>}
                    {s.latest?.pointInTime && <span className="block text-[11px] text-slate-500 dark:text-slate-400">{s.latest.pointInTime.year}年の値</span>}
                  </dd>
                </div>
              )
            })}
          </dl>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">
            <span>{SOURCES.worldbank.attribution}。取得日時：{formatFetchedAt(q.data.fetchedAt)}</span>
            <a className="link inline-flex items-center gap-0.5" href={worldBankCountryUrl(iso3)} target="_blank" rel="noopener noreferrer">世界銀行のページ <ExternalLink size={11} aria-hidden="true" /></a>
            {e.qid && <Link className="link" to={comparePath([e.qid])}>ほかの国と比べる</Link>}
          </p>
        </>
      )}
    </section>
  )
}

/** Open Library の書籍（ウィキデータに Open Library ID がある人物・作品） */
export function BooksSection({ entity: e }: { entity: Entity }) {
  // 登録されているすべての ID（最大5件）をまとめて検索する
  const ids = (e.externalIds?.openLibrary ?? []).slice(0, MAX_OL_IDS)
  const q = useOpenLibraryBooks(ids)
  if (!ids.length) return null
  const isAuthor = ids.some((x) => openLibraryKind(x) === 'author')
  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="books-h">
      <h2 id="books-h" className="mb-1 flex flex-wrap items-center gap-2 text-lg font-bold">
        <BookOpen size={18} className="text-brand-600" aria-hidden="true" /> {isAuthor ? 'この人物の書籍' : '書籍の情報'} <SourceBadge source="openlibrary" />
      </h2>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
        ウィキデータに登録された Open Library ID（
        {ids.map((id, i) => <span key={id}>{i > 0 && '、'}<a className="link" href={openLibraryIdUrl(id)} target="_blank" rel="noopener noreferrer">{id}</a></span>)}
        ）で対応づけています。版の数が多い順です。
      </p>
      {q.isPending && <SkeletonLines lines={4} />}
      {q.isError && <ErrorState compact error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.records.length === 0 && <p className="text-sm text-slate-500">Open Library に書籍が登録されていません。</p>}
      {q.data && q.data.records.length > 0 && (
        <ul className="divide-y divide-slate-100 text-sm dark:divide-white/5">
          {q.data.records.slice(0, 10).map((r) => (
            <li key={r.key} className="py-1.5">
              <a className="link inline-flex items-center gap-1 font-bold" href={r.url} target="_blank" rel="noopener noreferrer">{r.title} <ExternalLink size={11} aria-hidden="true" /></a>
              {r.meta.length > 0 && <span className="block text-xs text-slate-500 dark:text-slate-400">{r.meta.join(' ・ ')}</span>}
            </li>
          ))}
        </ul>
      )}
      {q.data && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">
          <span>{SOURCES.openlibrary.attribution}。{q.data.total !== undefined && q.data.total > 10 && `全 ${q.data.total.toLocaleString('ja-JP')} 件のうち 10 件を表示。`}取得日時：{formatFetchedAt(q.data.fetchedAt)}</span>
        </p>
      )}
    </section>
  )
}

/** ほかの情報源で探すリンク（詳細画面の探索メニュー用） */
export function CrossSearchLink({ entity: e, className }: { entity: Entity; className: string }) {
  return (
    <Link to={sourcesPath(e.title, e.lang)} className={className}>
      <Layers size={16} aria-hidden="true" /> <span className="flex-1">書籍・論文を横断検索</span> <span aria-hidden="true">→</span>
    </Link>
  )
}
