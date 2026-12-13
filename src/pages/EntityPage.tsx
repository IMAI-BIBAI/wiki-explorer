import { AlertCircle, BookMarked, CalendarRange, Clock, ExternalLink, FileText, GitCompareArrows, Map as MapIcon, Network, SlidersHorizontal, Star, Tag } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Link, useParams } from 'react-router'
import { PrintButton } from '../components/ui/PrintButton'
import { comparePath, entityPath, graphPath, isWikiLang, mapPath, queryPath, searchPath, timelinePath } from '../app/paths'
import { CategoryBadge } from '../components/ui/CategoryIcon'
import { EmptyState, ErrorState, SkeletonLines, SoonBadge } from '../components/ui/States'
import { FEATURES } from '../config/features'
import { EntityImage } from '../features/entity/ImageCredit'
import { PropertyValueView } from '../features/entity/PropertyValueView'
import { RelatedArticles } from '../features/entity/RelatedArticles'
import { AllPropertiesSection } from '../features/entity/AllPropertiesSection'
import { RelationsSection } from '../features/entity/RelationsSection'
import { BooksSection, CrossSearchLink, WorldBankSection } from '../features/entity/ExternalSourcesSections'
import { useDisambiguation, useEntityCategory, useEntityDetail } from '../hooks/queries'
import { useDocumentTitle } from '../hooks/useUi'
import type { EntityDetail } from '../services/providers/explorer'
import { WIKIPEDIA_TEXT_LICENSE } from '../services/providers/explorer'
import { COMPARE_MAX, compareStore, favoriteKey, favoritesStore, toggleCompare, toggleFavorite, useStore } from '../storage/localStore'
import type { CategoryId, Entity, WikiLang } from '../types/models'
import { formatFetchedAt } from '../utils/date'
import { takeArticleText } from '../utils/extract'

/** カテゴリーごとに必ず表示する項目（値がなければ「未取得」と表示） */
const REQUIRED_ROWS: Partial<Record<CategoryId, Array<{ pid: string; label: string }>>> = {
  person: [{ pid: 'P569', label: '生年月日' }, { pid: 'P19', label: '出生地' }, { pid: 'P27', label: '国籍' }, { pid: 'P106', label: '職業' }],
  organization: [{ pid: 'P571', label: '設立・成立' }, { pid: 'P159', label: '本社所在地' }, { pid: 'P112', label: '創業者・設立者' }],
  country: [{ pid: 'P36', label: '首都' }, { pid: 'P1082', label: '人口' }, { pid: 'P2046', label: '面積' }],
  place: [{ pid: 'P17', label: '国' }, { pid: 'P625', label: '座標' }],
  architecture: [{ pid: 'P17', label: '国' }, { pid: 'P571', label: '設立・成立' }, { pid: 'P625', label: '座標' }],
  film: [{ pid: 'P57', label: '監督' }, { pid: 'P577', label: '公開日・発売日' }],
  book: [{ pid: 'P50', label: '作者' }, { pid: 'P577', label: '公開日・発売日' }],
  game: [{ pid: 'P577', label: '公開日・発売日' }, { pid: 'P136', label: 'ジャンル' }],
}

export function EntityPage() {
  const params = useParams()
  const lang: WikiLang = isWikiLang(params.lang) ? params.lang : 'ja'
  const title = params.title ?? ''
  const q = useEntityDetail(lang, title)
  useDocumentTitle(q.data?.entity.title ?? title)

  if (q.isPending) return <EntitySkeleton />
  if (q.isError) {
    return <div className="mx-auto max-w-3xl px-3 py-8"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>
  }
  if (!q.data) {
    return (
      <div className="mx-auto max-w-3xl px-3 py-8">
        <div className="panel">
          <EmptyState title={`「${title}」という記事は見つかりませんでした`}>
            <Link className="link" to={searchPath(title, lang)}>「{title}」で全文検索する</Link>
          </EmptyState>
        </div>
      </div>
    )
  }
  return <EntityView detail={q.data} />
}

function EntityView({ detail }: { detail: EntityDetail }) {
  const { keywords, omitted, warnings, imageRejectedReason } = detail
  // カテゴリーは本文とは別に取得し、判定できたら反映する
  const cat = useEntityCategory(detail.entity.category ? undefined : detail.entity.qid)
  const e: Entity = { ...detail.entity, category: detail.entity.category ?? cat.category }
  return (
    <div
      className="mx-auto grid max-w-[1600px] gap-4 px-3 py-4 sm:px-5
        [grid-template-areas:'head'_'side'_'body'_'left']
        lg:grid-cols-[minmax(0,1fr)_330px] lg:grid-rows-[auto_auto_auto_1fr] lg:[grid-template-areas:'head_side'_'body_side'_'left_side'_'._side']
        xl:grid-cols-[230px_minmax(0,1fr)_350px] xl:grid-rows-[auto_auto_1fr] xl:[grid-template-areas:'left_head_side'_'left_body_side'_'left_._side']"
    >
      <div className="min-w-0 [grid-area:head]">
        <EntityHeader entity={e} warnings={warnings} categoryState={cat} />
      </div>

      <aside className="min-w-0 space-y-4 [grid-area:side] lg:sticky lg:top-[72px] lg:self-start" aria-label="基本情報">
        <section className="panel overflow-hidden">
          <EntityImage image={e.image} category={e.category ?? 'other'} alt={e.title} rejectedReason={imageRejectedReason} />
        </section>
        <BasicInfo entity={e} omitted={omitted} />
        <LocationMap entity={e} />
        <Sources entity={e} />
      </aside>

      <div className="min-w-0 space-y-4 [grid-area:body]">
        {e.isDisambiguation ? <Disambiguation entity={e} /> : <Summary key={`${e.lang}:${e.title}`} entity={e} />}
        {!e.isDisambiguation && <RelationsSection qid={e.qid} lang={e.lang} title={e.title} />}
        {!e.isDisambiguation && <WorldBankSection entity={e} />}
        {!e.isDisambiguation && <BooksSection entity={e} />}
        {!e.isDisambiguation && <RelatedArticles lang={e.lang} title={e.title} />}
        {!e.isDisambiguation && <AllPropertiesSection key={e.qid} qid={e.qid} lang={e.lang} />}
      </div>

      <aside className="min-w-0 space-y-4 [grid-area:left] xl:sticky xl:top-[72px] xl:self-start" aria-label="探索メニュー・関連キーワード">
        <ExploreMenu entity={e} />
        <Keywords keywords={keywords} lang={e.lang} />
      </aside>
    </div>
  )
}

function EntityHeader({ entity: e, warnings, categoryState }: {
  entity: Entity
  warnings: string[]
  categoryState: { loading: boolean; failed: boolean; retry: () => void }
}) {
  const favorites = useStore(favoritesStore)
  const isFav = favorites.some((f) => f.key === favoriteKey(e.lang, e.title))
  const [notice, setNotice] = useState('')
  const otherLabel = e.lang === 'ja' ? '英語名称' : '日本語名称'

  const onFav = () => {
    const r = toggleFavorite({ lang: e.lang, title: e.title, qid: e.qid, description: e.description, category: e.category ?? 'other' })
    setNotice(!r.ok ? '保存容量が不足しているため、ブラウザに保存できませんでした' : r.added ? 'お気に入りに登録しました' : 'お気に入りから外しました')
  }

  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            {e.category ? <CategoryBadge id={e.category} /> : categoryState.loading ? (
              <span className="skeleton inline-block h-5 w-16 rounded-full" aria-label="カテゴリーを判定中" />
            ) : categoryState.failed ? (
              <button type="button" onClick={categoryState.retry} className="chip bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-400" title="再試行">
                カテゴリー未判定（再試行）
              </button>
            ) : null}
            {e.isDisambiguation && (
              <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200"><BookMarked size={12} aria-hidden="true" /> 曖昧さ回避ページ</span>
            )}
            {e.qid && <span className="chip bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400">{e.qid}</span>}
          </div>
          <h1 className="text-2xl font-bold leading-tight sm:text-[28px]">{e.title}</h1>
          {e.description && <p className="mt-1 text-[15px] text-slate-600 dark:text-slate-300">{e.description}</p>}
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <div className="flex gap-1.5"><dt className="text-slate-500 dark:text-slate-400">読み方</dt><dd>{e.reading ?? <Unknown />}</dd></div>
            <div className="flex gap-1.5">
              <dt className="text-slate-500 dark:text-slate-400">{otherLabel}</dt>
              <dd>
                {e.otherLangTitle
                  ? <Link className="link" to={entityPath(e.lang === 'ja' ? 'en' : 'ja', e.otherLangTitle)}>{e.otherLangTitle}</Link>
                  : <Unknown />}
              </dd>
            </div>
          </dl>
        </div>
        {/* スマートフォンでは 2 列に並べて横にはみ出さないようにする */}
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:min-w-0 sm:flex-wrap [&>*]:whitespace-nowrap">
          <button type="button" onClick={onFav} aria-pressed={isFav} className={isFav ? 'btn bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-400/15 dark:text-amber-200' : 'btn-outline'}>
            <Star size={16} fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" /> {isFav ? '登録済み' : 'お気に入り'}
          </button>
          {!e.isDisambiguation && (
            <>
              <Link to={graphPath(e.lang, e.title)} className="btn-primary">
                <Network size={16} aria-hidden="true" /> 相関図で見る
              </Link>
              {e.qid && (
                <>
                  <CompareButton qid={e.qid} label={e.title} onNotice={setNotice} />
                  <Link to={timelinePath(e.lang, e.title)} className="btn-outline"><CalendarRange size={16} aria-hidden="true" /> 年表</Link>
                  <Link to={mapPath(e.lang, e.title)} className="btn-outline"><MapIcon size={16} aria-hidden="true" /> 地図</Link>
                </>
              )}
            </>
          )}
          <a href={e.wikipediaUrl} target="_blank" rel="noopener noreferrer" className="btn-outline no-print">
            ウィキペディア <ExternalLink size={14} aria-hidden="true" />
          </a>
          <PrintButton />
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{notice}</p>
      {notice && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400" aria-hidden="true">{notice}</p>}
      {warnings.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">
          <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {warnings.join('／')}（表示できる情報のみ表示しています）
        </p>
      )}
    </section>
  )
}

/** 比較に追加・解除するボタン（追加済みなら比較の画面へのリンクも出す） */
function CompareButton({ qid, label, onNotice }: { qid: string; label: string; onNotice: (s: string) => void }) {
  const list = useStore(compareStore)
  const added = list.some((x) => x.qid === qid)
  const onClick = () => {
    const r = toggleCompare({ qid, label })
    if (r.full) onNotice(`比較できるのは最大${COMPARE_MAX}件です。比較の画面でどれかを外してください`)
    else if (!r.ok) onNotice('保存容量が不足しているため、ブラウザに保存できませんでした')
    else onNotice(r.added ? `比較に追加しました（${list.length + 1}/${COMPARE_MAX}件）` : '比較から外しました')
  }
  return (
    <>
      <button type="button" onClick={onClick} aria-pressed={added} className={added ? 'btn bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-600/20 dark:text-blue-200' : 'btn-outline'}>
        <GitCompareArrows size={16} aria-hidden="true" /> {added ? '比較に追加済み' : '比較に追加'}
      </button>
      {added && list.length >= 1 && (
        <Link to={comparePath(list.map((x) => x.qid))} className="btn-outline">比較を見る（{list.length}）</Link>
      )}
    </>
  )
}

// 小さな地図（Leaflet）は座標がある項目でだけ読み込む
const MiniMap = lazy(() => import('../features/map/MiniMap'))

/** この項目の座標（地球上のもの）を小さな地図で表示する */
function LocationMap({ entity: e }: { entity: Entity }) {
  const c = e.properties.find((p) => p.pid === 'P625' && p.value.type === 'coordinate')?.value
  if (!c || c.type !== 'coordinate' || (c.globe && c.globe !== 'Q2')) return null
  return (
    <section className="panel overflow-hidden" aria-labelledby="loc-h">
      <h2 id="loc-h" className="panel-title px-3 pb-1 pt-3">位置</h2>
      <Suspense fallback={<div className="h-48 animate-pulse bg-slate-100 dark:bg-white/5" />}>
        <MiniMap lat={c.lat} lon={c.lon} label={e.title} />
      </Suspense>
      <p className="px-3 py-2 text-right">
        <Link className="link text-xs font-bold" to={mapPath(e.lang, e.title)}>関係する場所も地図で見る</Link>
      </p>
    </section>
  )
}

/** 概要の表示文字数（最初は冒頭のみでこの量まで、「もっと読む」で本文の節を含めてこの量まで） */
const SUMMARY_CHARS = { initial: 2000, expanded: 6000 } as const

function Summary({ entity: e }: { entity: Entity }) {
  const [expanded, setExpanded] = useState(false)
  const article = e.article ?? { intro: (e.extract ?? '').split(/\n+/).map((p) => p.trim()).filter(Boolean), sections: [] }
  // 最初は冒頭（概要）だけを表示し、本文の節は「もっと読む」で表示する
  const shown = expanded
    ? takeArticleText(article, SUMMARY_CHARS.expanded)
    : takeArticleText({ intro: article.intro, sections: [] }, SUMMARY_CHARS.initial)
  const hasSections = article.sections.some((s) => s.paragraphs.length > 0)
  const canExpand = !expanded && (shown.truncated || hasSections)
  const empty = shown.intro.length === 0 && shown.sections.length === 0
  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="summary-h">
      <h2 id="summary-h" className="mb-2 flex items-center gap-2 text-lg font-bold"><FileText size={18} className="text-brand-600" aria-hidden="true" /> 概要</h2>
      {empty ? (
        <p className="text-sm text-slate-500">概要は取得できませんでした。</p>
      ) : (
        <div id="summary-body" className="space-y-3 text-[15px] leading-[1.9]">
          {shown.intro.map((p, i) => <p key={`i${i}`}>{p}</p>)}
          {shown.sections.map((s, i) => (
            <div key={`s${i}`} className="space-y-2">
              {s.level <= 2
                ? <h3 className="mt-5 border-l-4 border-brand-600 pl-2 text-base font-bold leading-snug">{s.heading}</h3>
                : <h4 className="mt-3 text-[15px] font-bold leading-snug text-slate-700 dark:text-slate-200">{s.heading}</h4>}
              {s.paragraphs.map((p, j) => <p key={j}>{p}</p>)}
            </div>
          ))}
        </div>
      )}
      {canExpand && (
        <button type="button" className="btn-outline mt-4 w-full" onClick={() => setExpanded(true)} aria-expanded={false} aria-controls="summary-body">
          もっと読む
        </button>
      )}
      {expanded && (
        <button type="button" className="btn-outline mt-4 w-full" aria-expanded={true} aria-controls="summary-body"
          onClick={() => {
            setExpanded(false)
            // 折りたたむと本文が短くなるので、概要の見出しが見える位置に戻す
            document.getElementById('summary-h')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
          }}>
          折りたたむ
        </button>
      )}
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/5 dark:text-slate-400">
        出典：<a className="link" href={e.wikipediaUrl} target="_blank" rel="noopener noreferrer">{e.lang === 'ja' ? '日本語版' : '英語版'}ウィキペディア「{e.title}」</a>
        の本文（脚注・参考文献などの節は除いています）。本文は <a className="link" href={WIKIPEDIA_TEXT_LICENSE.url} target="_blank" rel="noopener noreferrer">{WIKIPEDIA_TEXT_LICENSE.name}</a> のもとで利用しています。
        {shown.truncated && !canExpand && <>続きは<a className="link" href={e.wikipediaUrl} target="_blank" rel="noopener noreferrer">記事</a>でご覧ください。</>}
      </p>
    </section>
  )
}

function Disambiguation({ entity: e }: { entity: Entity }) {
  const q = useDisambiguation(e.lang, e.title)
  return (
    <section className="panel p-4 sm:p-5" aria-labelledby="disambig-h">
      <h2 id="disambig-h" className="text-lg font-bold">「{e.title}」が指す可能性のある項目</h2>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">同じ名前の項目が複数あります。探している項目を選んでください。</p>
      {q.isPending && <SkeletonLines lines={5} />}
      {q.isError && <ErrorState compact error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <ul className="grid gap-1 sm:grid-cols-2">
          {q.data.map((t) => (
            <li key={t}><Link className="link block rounded px-2 py-1 hover:bg-slate-50 dark:hover:bg-white/5" to={entityPath(e.lang, t)}>{t}</Link></li>
          ))}
        </ul>
      )}
    </section>
  )
}

function BasicInfo({ entity: e, omitted }: { entity: Entity; omitted: Record<string, number> }) {
  const groups = new Map<string, { label: string; props: Entity['properties'] }>()
  for (const p of e.properties) {
    const g = groups.get(p.pid) ?? { label: p.label, props: [] }
    g.props.push(p)
    groups.set(p.pid, g)
  }
  for (const r of (e.category && REQUIRED_ROWS[e.category]) || []) {
    if (!groups.has(r.pid)) groups.set(r.pid, { label: r.label, props: [] })
  }
  const rows = [...groups.entries()]

  return (
    <section className="panel p-4" aria-labelledby="basic-h">
      <h2 id="basic-h" className="panel-title mb-2"><Tag size={15} aria-hidden="true" /> 基本情報</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{e.qid ? '表示できる基本情報はありません。' : 'ウィキデータの項目がないため、基本情報は未取得です。'}</p>
      ) : (
        <dl className="divide-y divide-slate-100 text-sm dark:divide-white/5">
          {rows.map(([pid, g]) => (
            <div key={pid} className="grid grid-cols-[96px_minmax(0,1fr)] gap-2 py-1.5">
              <dt className="text-slate-500 dark:text-slate-400">{g.label}</dt>
              <dd className="min-w-0 break-words">
                {g.props.length === 0 ? <Unknown /> : (
                  <ul className="space-y-0.5">
                    {g.props.map((p, i) => <li key={i}><PropertyValueView prop={p} lang={e.lang} /></li>)}
                    {omitted[pid] ? <li className="text-xs text-slate-500 dark:text-slate-400">ほか {omitted[pid]} 件</li> : null}
                  </ul>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">基本情報の出典：ウィキデータ（CC0）。値は取得した時点のものです。</p>
    </section>
  )
}

function Sources({ entity: e }: { entity: Entity }) {
  return (
    <section className="panel p-4" aria-labelledby="src-h">
      <h2 id="src-h" className="panel-title mb-2"><ExternalLink size={15} aria-hidden="true" /> 出典・ライセンス</h2>
      <ul className="space-y-2 text-sm">
        {e.sources.map((s) => (
          <li key={s.source}>
            <a className="link inline-flex items-center gap-1" href={s.url} target="_blank" rel="noopener noreferrer">{s.label} <ExternalLink size={11} aria-hidden="true" /></a>
            {s.license && (
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                ライセンス：{s.licenseUrl ? <a className="link" href={s.licenseUrl} target="_blank" rel="noopener noreferrer">{s.license}</a> : s.license}
              </span>
            )}
          </li>
        ))}
        {e.image && (
          <li>
            <a className="link inline-flex items-center gap-1" href={e.image.sourceUrl} target="_blank" rel="noopener noreferrer">画像：{e.image.fileName} <ExternalLink size={11} aria-hidden="true" /></a>
            <span className="block text-xs text-slate-500 dark:text-slate-400">ライセンス：{e.image.licenseName}／作者：{e.image.artist ?? '不明'}</span>
          </li>
        )}
      </ul>
      <p className="mt-3 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
        <Clock size={12} aria-hidden="true" /> 情報取得日時：{formatFetchedAt(e.fetchedAt)}
      </p>
    </section>
  )
}

function ExploreMenu({ entity: e }: { entity: Entity }) {
  return (
    <section className="panel no-print p-3">
      <h2 className="panel-title mb-1.5 px-1"><Network size={15} aria-hidden="true" /> この項目を探索</h2>
      <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-1">
        <li>
          <Link to={graphPath(e.lang, e.title)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-brand-700 hover:bg-brand-600 hover:text-white dark:text-blue-300">
            <Network size={16} aria-hidden="true" /> <span className="flex-1">相関図</span> <ArrowRightIcon />
          </Link>
        </li>
        {e.qid && (e.category === 'person' || e.category === 'organization') && (
          <li>
            <Link
              to={e.category === 'person'
                ? queryPath('related-people', { person: e.qid, person_l: e.title }, true)
                : queryPath('subsidiaries', { company: e.qid, company_l: e.title }, true)}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-brand-700 hover:bg-brand-600 hover:text-white dark:text-blue-300">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="flex-1">{e.category === 'person' ? '関連する人物を条件検索' : '子会社を条件検索'}</span> <ArrowRightIcon />
            </Link>
          </li>
        )}
        {e.qid && !e.isDisambiguation && (
          <>
            <li>
              <Link to={timelinePath(e.lang, e.title)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-brand-700 hover:bg-brand-600 hover:text-white dark:text-blue-300">
                <CalendarRange size={16} aria-hidden="true" /> <span className="flex-1">年表</span> <ArrowRightIcon />
              </Link>
            </li>
            <li>
              <Link to={mapPath(e.lang, e.title)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-brand-700 hover:bg-brand-600 hover:text-white dark:text-blue-300">
                <MapIcon size={16} aria-hidden="true" /> <span className="flex-1">地図</span> <ArrowRightIcon />
              </Link>
            </li>
          </>
        )}
        {!e.isDisambiguation && (
          <li>
            <CrossSearchLink entity={e} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-brand-700 hover:bg-brand-600 hover:text-white dark:text-blue-300" />
          </li>
        )}
        {FEATURES.filter((f) => f.stage > 0 && f.id !== 'knowledge-map' && f.id !== 'query').map((f) => (
          <li key={f.id}>
            <span className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-500 dark:text-slate-400" aria-disabled="true" title={`第${f.stage}段階で追加予定`}>
              <f.icon size={16} aria-hidden="true" /> <span className="flex-1">{f.label}</span> <SoonBadge />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Keywords({ keywords, lang }: { keywords: string[]; lang: WikiLang }) {
  if (!keywords.length) return null
  return (
    <section className="panel p-3">
      <h2 className="panel-title mb-2 px-1"><Tag size={15} aria-hidden="true" /> 関連キーワード</h2>
      <ul className="flex flex-wrap gap-1.5 px-1">
        {keywords.slice(0, 24).map((k) => (
          <li key={k}>
            <Link to={searchPath(k, lang)} className="chip bg-slate-100 py-1 text-[12.5px] text-slate-700 transition-colors hover:bg-brand-600 hover:text-white dark:bg-white/5 dark:text-slate-200 dark:hover:bg-brand-600">{k}</Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">ウィキペディアの記事カテゴリーより</p>
    </section>
  )
}

const ArrowRightIcon = () => <span aria-hidden="true">→</span>

const Unknown = () => <span className="text-slate-500 dark:text-slate-400">未取得</span>

function EntitySkeleton() {
  return (
    <div className="mx-auto grid max-w-[1600px] gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_330px]" aria-busy="true" aria-label="読み込み中">
      <div className="space-y-4">
        <div className="panel space-y-3 p-5"><div className="skeleton h-4 w-24 rounded" /><div className="skeleton h-7 w-1/2 rounded" /><div className="skeleton h-3.5 w-2/3 rounded" /></div>
        <div className="panel p-5"><SkeletonLines lines={6} /></div>
      </div>
      <div className="space-y-4">
        <div className="panel skeleton h-64" />
        <div className="panel p-4"><SkeletonLines lines={5} /></div>
      </div>
    </div>
  )
}
