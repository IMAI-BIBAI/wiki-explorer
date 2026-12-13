import { ArrowLeft, ArrowRight, ChevronDown, ExternalLink, GitBranch, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { entityPath } from '../../app/paths'
import { ErrorState, SkeletonLines } from '../../components/ui/States'
import { RELATION_GROUPS, relationGroup } from '../../config/relations'
import { statementUrl } from '../../adapters/relations'
import { INCOMING_LIMIT, useIncomingRelations, useOutgoingRelations } from '../../hooks/queries'
import { wikidataUrl } from '../../services/wikidata/wikidata'
import type { RelationView, WikiLang } from '../../types/models'
import { formatWikiTime } from '../../utils/date'
import { safeExternalUrl } from '../../utils/sanitize'

/** 1 グループで最初に表示する件数 */
const PER_GROUP = 8

/**
 * ウィキデータの構造化された関係（要件 6.3 関連人物・企業・場所・出来事、6.4 関係性ラベル）。
 * 記事どうしのリンク（関連記事）とは区別して表示する。
 */
export function RelationsSection({ qid, lang, title }: { qid?: string; lang: WikiLang; title: string }) {
  const out = useOutgoingRelations(qid, lang)
  const inc = useIncomingRelations(qid, lang)

  if (!qid) {
    return (
      <section className="panel p-4 sm:p-5" aria-labelledby="rel-h">
        <Heading />
        <p className="text-sm text-slate-500">ウィキデータの項目がないため、構造化された関係は未取得です。</p>
      </section>
    )
  }

  const views = mergeRelationViews(out.data ?? [], inc.data ?? [])
  const groups = RELATION_GROUPS.map((g) => ({ group: g, items: views.filter((v) => v.group === g.id) })).filter((g) => g.items.length > 0)

  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="rel-h">
      <Heading />
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
        ウィキデータに登録された関係です（相関図では実線）。<ArrowRight size={11} className="inline" aria-label="右向き矢印" /> は「{title}」に登録された関係、
        <ArrowLeft size={11} className="inline" aria-label="左向き矢印" /> は他の項目から「{title}」への関係です。
      </p>

      {out.isPending && <SkeletonLines lines={4} />}
      {out.isError && <ErrorState compact error={out.error} onRetry={() => out.refetch()} />}

      {out.isSuccess && groups.length === 0 && !inc.isPending && (
        <p className="text-sm text-slate-500">登録されている関係はありません。</p>
      )}

      <div className="space-y-2">
        {groups.map(({ group, items }) => <Group key={group.id} id={group.id} items={items} lang={lang} />)}
      </div>

      <div className="mt-3 text-xs text-slate-500 dark:text-slate-400" role="status">
        {inc.isPending && <p className="flex items-center gap-1.5"><Loader2 size={13} className="animate-spin" aria-hidden="true" /> 他の項目からの関係を取得中…（ウィキデータの検索サービスを使うため、時間がかかることがあります）</p>}
        {inc.isError && (
          <p className="text-amber-700 dark:text-amber-300">
            他の項目からの関係を取得できませんでした（提供元の混雑など）。<button type="button" className="link" onClick={() => inc.refetch()}>再取得</button>
          </p>
        )}
        {inc.data && inc.data.length >= INCOMING_LIMIT && <p>他の項目からの関係は最初の {INCOMING_LIMIT} 件までを表示しています。</p>}
      </div>
      <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:text-slate-400 dark:border-white/5">
        出典：<a className="link" href={wikidataUrl(qid)} target="_blank" rel="noopener noreferrer">ウィキデータ {qid}</a>（CC0）。非推奨ランクの文は表示していません。
      </p>
    </section>
  )
}

/**
 * 同じ事実が両方の項目に登録されていることが多い（例: A の配偶者 B と B の配偶者 A、
 * A は B の一部 と B は A を含む）。この項目から見た表示名と相手が同じものは、
 * この項目に登録された文（出典の内容まで確認できる）だけを残す。
 */
export function mergeRelationViews(out: RelationView[], inc: RelationView[]): RelationView[] {
  const seen = new Set(out.map((v) => `${v.label}|${v.other.qid}`))
  return [...out, ...inc.filter((v) => !seen.has(`${v.label}|${v.other.qid}`))]
}

function Heading() {
  return <h2 id="rel-h" className="mb-1 flex items-center gap-2 text-lg font-bold"><GitBranch size={18} className="text-brand-600" aria-hidden="true" /> 関係（ウィキデータ）</h2>
}

/** グループ（大項目）は名前と件数だけを表示し、押すと中身を開く */
function Group({ id, items, lang }: { id: string; items: RelationView[]; lang: WikiLang }) {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const g = relationGroup(id)
  const shown = all ? items : items.slice(0, PER_GROUP)
  const listId = `rel-group-${id}`
  return (
    <div>
      <h3 className="text-sm font-bold">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={listId}
          className="flex w-full items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-left hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} aria-hidden="true" /> {g.label}
          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{items.length}件</span>
          <ChevronDown size={16} aria-hidden="true" className={`ml-auto shrink-0 text-slate-500 dark:text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      {open && (
        <div id={listId} className="mt-1">
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-white/5 dark:border-white/5">
            {shown.map((v, i) => <Row key={`${v.relation.statementId ?? i}-${v.direction}`} v={v} lang={lang} />)}
          </ul>
          {items.length > PER_GROUP && (
            <button type="button" className="link mt-1 text-xs" onClick={() => setAll((a) => !a)}>
              {all ? '一部だけ表示' : `すべて表示（${items.length}件）`}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function RelationPeriod({ v }: { v: Pick<RelationView, 'relation'> }) {
  const r = v.relation
  if (!r.start && !r.end && !r.pointInTime) return null
  const text = r.pointInTime && !r.start && !r.end
    ? formatWikiTime(r.pointInTime)
    : `${r.start ? formatWikiTime(r.start) : '開始時期不明'} 〜 ${r.end ? formatWikiTime(r.end) : ''}`
  return <span className="text-xs text-slate-500 dark:text-slate-400">（{text}）</span>
}

function Row({ v, lang }: { v: RelationView; lang: WikiLang }) {
  const [open, setOpen] = useState(false)
  const r = v.relation
  const name = v.other.title ?? v.other.label ?? v.other.qid
  return (
    <li className="px-2.5 py-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="chip shrink-0 bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-200">
          {v.direction === 'out' ? <ArrowRight size={11} aria-label="この項目から" /> : <ArrowLeft size={11} aria-label="他の項目から" />}
          {v.label}
        </span>
        {v.other.title
          ? <Link className="link font-bold" to={entityPath(lang, v.other.title)}>{name}</Link>
          : (
            <a className="link inline-flex items-center gap-0.5 font-bold" href={wikidataUrl(v.other.qid)} target="_blank" rel="noopener noreferrer"
              title={`${lang === 'ja' ? '日本語版' : '英語版'}ウィキペディアに記事がないため、ウィキデータを開きます`}>
              {v.other.label ?? `名称未取得（${v.other.qid}）`} <ExternalLink size={11} aria-hidden="true" />
            </a>
          )}
        <RelationPeriod v={v} />
        {r.rank === 'preferred' && <span className="chip bg-emerald-50 text-[11px] text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300">推奨</span>}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="ml-auto shrink-0 text-xs text-slate-500 hover:text-brand-600 dark:text-slate-400">
          出典 {r.referenceCount}件 {open ? '▴' : '▾'}
        </button>
      </div>
      {v.other.description && <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{v.other.description}</p>}
      {open && <SourceList v={v} />}
    </li>
  )
}

export function SourceList({ v }: { v: Pick<RelationView, 'relation'> }) {
  const r = v.relation
  return (
    <div className="mt-1.5 rounded-md bg-slate-50 px-2.5 py-2 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
      {r.sources && r.sources.length > 0 ? (
        <ul className="space-y-1">
          {r.sources.map((s, i) => {
            const url = s.url ? safeExternalUrl(s.url) : undefined
            return (
              <li key={i}>
                {s.statedIn && <span>資料：{s.statedIn.label ?? s.statedIn.qid} </span>}
                {s.importedFrom && <span>移入元：{s.importedFrom.label ?? s.importedFrom.qid} </span>}
                {url && <a className="link break-all" href={url} target="_blank" rel="noopener noreferrer nofollow">{url}</a>}
                {s.retrieved && <span className="text-slate-500 dark:text-slate-400">（閲覧日 {formatWikiTime(s.retrieved)}）</span>}
              </li>
            )
          })}
        </ul>
      ) : r.referenceCount > 0 ? (
        <p>出典が {r.referenceCount} 件登録されています。内容はウィキデータで確認できます。</p>
      ) : (
        <p>この関係には出典が登録されていません。</p>
      )}
      <a className="link mt-1 inline-flex items-center gap-0.5" href={statementUrl(r)} target="_blank" rel="noopener noreferrer">
        ウィキデータで確認（{r.subject} / {r.pid}） <ExternalLink size={10} aria-hidden="true" />
      </a>
    </div>
  )
}
