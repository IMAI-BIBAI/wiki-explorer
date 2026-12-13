// 地図の地点を集める（ウィキデータの座標と場所の関係 → 地図の共通形式）。

import { coordinateRowsOf, extractPlaceRefs, pickCoordinate, type MapPlace, type PlaceRole } from '../../adapters/places'
import type { RelatedItem, WikiLang } from '../../types/models'
import { fetchCoordinates, fetchEntity, fetchItems, isQid } from '../wikidata/wikidata'

/** 地図に表示する地点の上限（相関図から開いた場合も含む） */
export const MAP_POINT_LIMIT = 200

export interface PlacesData {
  places: MapPlace[]
  /** 関係する場所の座標を取得できなかった（Query Service の混雑など） */
  coordinatesFailed: boolean
  fetchedAt: string
}

async function withCoordinates(qids: string[], signal?: AbortSignal) {
  try {
    return { coords: await fetchCoordinates(qids, signal), failed: false }
  } catch (e) {
    if (signal?.aborted) throw e
    return { coords: new Map(), failed: true }
  }
}

/** 1 つの項目に関係する場所（自身の座標・出生地・本社所在地など） */
export async function getPlaces(qid: string, lang: WikiLang, signal?: AbortSignal): Promise<PlacesData> {
  if (!isQid(qid)) return { places: [], coordinatesFailed: false, fetchedAt: new Date().toISOString() }
  const raw = await fetchEntity(qid, signal)
  if (!raw) return { places: [], coordinatesFailed: false, fetchedAt: new Date().toISOString() }
  const refs = extractPlaceRefs(raw)
  const refQids = [...refs.keys()].slice(0, MAP_POINT_LIMIT - 1)
  const [items, coordResult] = await Promise.all([
    fetchItems([qid, ...refQids], lang, signal).catch(() => new Map<string, RelatedItem>()),
    refQids.length ? withCoordinates(refQids, signal) : Promise.resolve({ coords: new Map(), failed: false }),
  ])

  const places: MapPlace[] = []
  const selfRows = coordinateRowsOf(raw)
  if (selfRows.length) {
    const p = pickCoordinate(selfRows)
    places.push({ ...itemInfo(qid, items), coord: p.coord, otherGlobe: p.otherGlobe, roles: [{ kind: 'self', pid: 'P625', subject: qid }] })
  }
  for (const q of refQids) {
    const p = pickCoordinate(coordResult.coords.get(q))
    places.push({ ...itemInfo(q, items), coord: p.coord, otherGlobe: p.otherGlobe, roles: refs.get(q) ?? [] })
  }
  return { places, coordinatesFailed: coordResult.failed, fetchedAt: new Date().toISOString() }
}

/** 相関図に表示中の項目のうち、座標がある項目（相関図との連動） */
export async function getGraphPlaces(nodes: Array<{ qid: string; title?: string; label?: string }>, signal?: AbortSignal): Promise<PlacesData> {
  const list = nodes.filter((n) => isQid(n.qid)).slice(0, MAP_POINT_LIMIT)
  const coords = await fetchCoordinates(list.map((n) => n.qid), signal)
  const role: PlaceRole = { kind: 'graph', pid: 'P625' }
  const places = list.map((n) => {
    const p = pickCoordinate(coords.get(n.qid))
    return { qid: n.qid, title: n.title, label: n.label ?? n.title, coord: p.coord, otherGlobe: p.otherGlobe, roles: [{ ...role, subject: n.qid }] }
  })
  return { places, coordinatesFailed: false, fetchedAt: new Date().toISOString() }
}

function itemInfo(qid: string, items: Map<string, RelatedItem>) {
  const it = items.get(qid)
  return { qid, label: it?.label, description: it?.description, title: it?.title }
}
