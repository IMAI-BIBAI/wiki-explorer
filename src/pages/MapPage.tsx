import { ArrowRight, ExternalLink, Info, Loader2, MapPin, Network, Scan } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { entityPath, graphPath, isWikiLang } from '../app/paths'
import { EmptyState, ErrorState, SkeletonLines } from '../components/ui/States'
import { PLACE_KIND_ORDER, PLACE_KINDS, roleStatementUrl, type MapPlace, type PlaceKind } from '../adapters/places'
import { LeafletMap, type LeafletMapHandle, type MapMarker } from '../features/map/LeafletMap'
import { useEntityDetail, useGraphPlaces, usePlaces } from '../hooks/queries'
import { useDocumentTitle } from '../hooks/useUi'
import { MAP_POINT_LIMIT } from '../services/providers/places'
import { wikidataUrl } from '../services/wikidata/wikidata'
import type { WikiLang } from '../types/models'
import { formatFetchedAt } from '../utils/date'

/** 相関図から地図を開くときに渡す項目（画面遷移の state で受け取る） */
export interface GraphNodeRef { qid: string; title?: string; label?: string }

const nameOf = (p: MapPlace) => p.title ?? p.label ?? p.qid

const formatCoord = (lat: number, lon: number) =>
  `${lat >= 0 ? '北緯' : '南緯'}${Math.abs(lat).toFixed(4)}度、${lon >= 0 ? '東経' : '西経'}${Math.abs(lon).toFixed(4)}度`

export default function MapPage() {
  const params = useParams()
  const lang: WikiLang = isWikiLang(params.lang) ? params.lang : 'ja'
  const title = params.title ?? ''
  const location = useLocation()
  const graphNodes = (location.state as { graphNodes?: GraphNodeRef[] } | null)?.graphNodes
  const fromGraph = !!graphNodes?.length

  const detail = useEntityDetail(lang, title)
  const entity = detail.data?.entity
  const qid = entity?.qid
  const placesQ = usePlaces(fromGraph ? undefined : qid, lang)
  const graphQ = useGraphPlaces(fromGraph ? graphNodes : undefined, lang)
  const q = fromGraph ? graphQ : placesQ
  const entityTitle = entity?.title ?? title
  useDocumentTitle(fromGraph ? `${entityTitle} の相関図の地図` : `${entityTitle} の地図`)

  const [hidden, setHidden] = useState<Set<PlaceKind>>(new Set())
  const [selectedId, setSelectedId] = useState<string>()
  const mapRef = useRef<LeafletMapHandle>(null)
  useEffect(() => { setSelectedId(undefined); setHidden(new Set()) }, [lang, title, fromGraph])

  const places = q.data?.places ?? []
  const located = places.filter((p) => p.coord)
  const missing = places.filter((p) => !p.coord)
  const shownKind = (p: MapPlace) => p.roles.find((r) => !hidden.has(r.kind))?.kind
  const visible = located.filter((p) => shownKind(p))
  const markers: MapMarker[] = useMemo(() => visible.map((p) => ({
    id: p.qid,
    lat: p.coord!.lat,
    lon: p.coord!.lon,
    color: PLACE_KINDS[shownKind(p)!].color,
    label: `${nameOf(p)}（${p.roles.map((r) => PLACE_KINDS[r.kind].label).join('・')}）`,
  })), [q.data, hidden])
  const counts = new Map<PlaceKind, number>()
  for (const p of located) for (const r of p.roles) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1)
  const selected = places.find((p) => p.qid === selectedId)

  const select = (id: string) => { setSelectedId(id); mapRef.current?.focus(id) }
  const toggle = (k: PlaceKind) => setHidden((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  if (detail.isPending) return <div className="mx-auto max-w-3xl px-3 py-8"><SkeletonLines lines={6} /></div>
  if (detail.isError) return <div className="mx-auto max-w-3xl px-3 py-8"><ErrorState error={detail.error} onRetry={() => detail.refetch()} /></div>
  if (!entity) {
    return <div className="mx-auto max-w-3xl px-3 py-8"><div className="panel"><EmptyState title={`「${title}」という記事は見つかりませんでした`} /></div></div>
  }

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-3 sm:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <MapPin size={22} className="text-brand-600" aria-hidden="true" />
            {fromGraph ? `「${entityTitle}」の相関図の項目の地図` : `「${entityTitle}」に関係する場所`}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            地図に表示 {visible.length} 件・座標未取得 {missing.length} 件{fromGraph && `（相関図の項目 ${graphNodes!.length} 件のうち、ウィキデータの項目があるもの最大 ${MAP_POINT_LIMIT} 件を確認）`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link to={entityPath(lang, entityTitle)} className="btn-outline !min-h-9">詳細</Link>
          <Link to={graphPath(lang, entityTitle)} className="btn-outline !min-h-9"><Network size={15} aria-hidden="true" /> {fromGraph ? '相関図に戻る' : '相関図で見る'}</Link>
          {fromGraph && <Link to={`/map/${lang}/${encodeURIComponent(entityTitle)}`} replace state={null} className="btn-outline !min-h-9"><MapPin size={15} aria-hidden="true" /> 「{entityTitle}」に関係する場所</Link>}
        </div>
      </div>

      {!qid ? (
        <div className="panel p-4 text-sm text-slate-500">ウィキデータの項目がないため、座標は未取得です。</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="min-w-0" aria-label="地図">
            <div className="panel relative overflow-hidden">
              <LeafletMap ref={mapRef} markers={markers} selectedId={selectedId} onSelect={setSelectedId}
                className="h-[60vh] min-h-[380px] w-full lg:h-[calc(100dvh-180px)]" ariaLabel="関係する場所の地図" />
              <button type="button" onClick={() => mapRef.current?.fitAll()} title="全体を表示" aria-label="全体を表示"
                className="absolute right-3 top-3 z-[500] flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-600 shadow hover:bg-brand-600 hover:text-white dark:border-white/10 dark:bg-[#111a30]/95 dark:text-slate-300">
                <Scan size={18} />
              </button>
              {q.isPending && (
                <div className="absolute inset-0 z-[500] flex items-center justify-center bg-white/60 dark:bg-black/30">
                  <p className="flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm shadow dark:bg-[#111a30]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> 場所と座標を取得しています…</p>
                </div>
              )}
            </div>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              地図：© <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors。
              座標：<a className="link" href={wikidataUrl(qid)} target="_blank" rel="noopener noreferrer">ウィキデータ</a>（CC0）の座標（P625）。座標が登録されていない場所は推測で置かず、一覧に「座標未取得」として表示します。
              {q.data && `取得日時：${formatFetchedAt(q.data.fetchedAt)}`}
            </p>
          </section>

          <aside className="min-w-0 space-y-4" aria-label="地点の絞り込みと一覧">
            {q.isError && <ErrorState compact error={q.error} onRetry={() => q.refetch()} />}
            {q.data?.coordinatesFailed && (
              <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-100" role="status">
                <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>関係する場所の座標を取得できませんでした（提供元の混雑など）。<button type="button" className="link" onClick={() => q.refetch()}>再取得</button></span>
              </p>
            )}

            {selected && <PlacePanel place={selected} lang={lang} />}

            {counts.size > 0 && (
              <section className="panel p-3">
                <h2 className="panel-title mb-2 px-1">場所の種類</h2>
                <ul className="grid grid-cols-2 gap-0.5 lg:grid-cols-1">
                  {PLACE_KIND_ORDER.filter((k) => counts.has(k)).map((k) => (
                    <li key={k}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-brand-50 dark:hover:bg-brand-600/15">
                        <input type="checkbox" checked={!hidden.has(k)} onChange={() => toggle(k)} className="h-4 w-4 accent-brand-600" />
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: PLACE_KINDS[k].color }} aria-hidden="true" />
                        <span className="flex-1">{PLACE_KINDS[k].label}</span>
                        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{counts.get(k)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {q.isSuccess && places.length === 0 && (
              <div className="panel p-4 text-sm text-slate-500">
                {fromGraph ? '相関図の項目に、座標を確認できる項目がありませんでした。' : 'この項目には、座標・出生地・所在地などの場所が登録されていません。'}
              </div>
            )}

            {visible.length > 0 && (
              <section className="panel p-3">
                <h2 className="panel-title mb-2 px-1">地図上の場所（{visible.length}）</h2>
                <ul className="max-h-[40vh] space-y-0.5 overflow-y-auto">
                  {visible.map((p) => (
                    <li key={p.qid}>
                      <button type="button" onClick={() => select(p.qid)} aria-pressed={p.qid === selectedId}
                        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${p.qid === selectedId ? 'bg-brand-600 font-bold text-white' : 'hover:bg-brand-50 dark:hover:bg-brand-600/15'}`}>
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/60" style={{ background: PLACE_KINDS[shownKind(p)!].color }} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{nameOf(p)}</span>
                        <span className={`shrink-0 text-[11px] ${p.qid === selectedId ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>{p.roles.map((r) => PLACE_KINDS[r.kind].label).join('・')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {missing.length > 0 && (
              <section className="panel p-3">
                <details>
                  <summary className="panel-title cursor-pointer px-1">座標未取得（{missing.length}）</summary>
                  <p className="mt-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">座標が登録されていない、または地球以外の天体の座標のため、地図には表示していません。</p>
                  <ul className="mt-1 max-h-60 space-y-0.5 overflow-y-auto px-1 text-sm">
                    {missing.map((p) => (
                      <li key={p.qid} className="flex items-baseline gap-2">
                        {p.title ? <Link className="link" to={entityPath(lang, p.title)}>{nameOf(p)}</Link>
                          : <a className="link" href={wikidataUrl(p.qid)} target="_blank" rel="noopener noreferrer">{nameOf(p)}</a>}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{p.otherGlobe ? '地球以外の座標' : p.roles.map((r) => PLACE_KINDS[r.kind].label).join('・')}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

function PlacePanel({ place: p, lang }: { place: MapPlace; lang: WikiLang }) {
  return (
    <section className="panel overflow-hidden" aria-labelledby="place-h">
      <div className="border-b border-slate-100 p-4 dark:border-white/5">
        <div className="mb-1 flex flex-wrap gap-1">
          {p.roles.map((r) => (
            <span key={r.kind} className="chip text-white" style={{ background: PLACE_KINDS[r.kind].color }}>{PLACE_KINDS[r.kind].label}</span>
          ))}
        </div>
        <h2 id="place-h" className="text-lg font-bold leading-snug">{nameOf(p)}</h2>
        {p.description && <p className="text-sm text-slate-500 dark:text-slate-400">{p.description}</p>}
      </div>
      <div className="space-y-3 p-4 text-sm">
        {p.coord && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            座標：{formatCoord(p.coord.lat, p.coord.lon)}（ウィキデータ P625）
          </p>
        )}
        <ul className="space-y-0.5 text-xs">
          {p.roles.map((r) => {
            const url = roleStatementUrl(r)
            return url ? (
              <li key={r.kind}>
                <a className="link inline-flex items-center gap-0.5" href={url} target="_blank" rel="noopener noreferrer">
                  {PLACE_KINDS[r.kind].label}の文をウィキデータで確認（{r.pid}） <ExternalLink size={10} aria-hidden="true" />
                </a>
              </li>
            ) : null
          })}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          {p.title ? (
            <>
              <Link to={entityPath(lang, p.title)} className="btn-outline">詳細を見る <ArrowRight size={15} aria-hidden="true" /></Link>
              <Link to={graphPath(lang, p.title)} className="btn-outline"><Network size={15} aria-hidden="true" /> 相関図で見る</Link>
            </>
          ) : (
            <a href={wikidataUrl(p.qid)} target="_blank" rel="noopener noreferrer" className="btn-outline col-span-2">ウィキデータ <ExternalLink size={14} aria-hidden="true" /></a>
          )}
        </div>
      </div>
    </section>
  )
}
