import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { MAP_CONFIG } from '../../config/mapConfig'

export interface MapMarker {
  id: string
  lat: number
  lon: number
  color: string
  /** マーカーに重ねて表示する名前（テキストとして表示する） */
  label: string
}

export interface LeafletMapHandle {
  fitAll: () => void
  focus: (id: string) => void
  invalidate: () => void
}

const WORLD_VIEW: [L.LatLngExpression, number] = [[25, 10], 2]

/**
 * Leaflet の地図（OpenStreetMap のタイル）。マーカーは画像を使わない円で描く。
 * 名前は textContent で入れ、外部の文字列を HTML として扱わない。
 */
export const LeafletMap = forwardRef<LeafletMapHandle, {
  markers: MapMarker[]
  selectedId?: string
  onSelect?: (id: string) => void
  scrollWheelZoom?: boolean
  className?: string
  ariaLabel: string
}>(function LeafletMap({ markers, selectedId, onSelect, scrollWheelZoom = true, className, ariaLabel }, ref) {
  const divRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map>(null)
  const layerRef = useRef<L.LayerGroup>(null)
  const markerRefs = useRef(new Map<string, L.CircleMarker>())
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const markersRef = useRef(markers)
  markersRef.current = markers

  const fitAll = () => {
    const map = mapRef.current
    const list = markersRef.current
    if (!map) return
    if (list.length === 0) map.setView(...WORLD_VIEW)
    else if (list.length === 1) map.setView([list[0].lat, list[0].lon], MAP_CONFIG.singlePointZoom)
    else map.fitBounds(L.latLngBounds(list.map((m) => [m.lat, m.lon])), { padding: [36, 36], maxZoom: MAP_CONFIG.fitMaxZoom })
  }

  useImperativeHandle(ref, () => ({
    fitAll,
    focus: (id) => {
      const m = markerRefs.current.get(id)
      const map = mapRef.current
      if (!m || !map) return
      map.setView(m.getLatLng(), Math.max(map.getZoom(), 6))
      m.openTooltip()
    },
    invalidate: () => mapRef.current?.invalidateSize(),
  }))

  // 地図の作成（1 回だけ）
  useEffect(() => {
    if (!divRef.current) return
    const map = L.map(divRef.current, { worldCopyJump: true, scrollWheelZoom })
    L.tileLayer(MAP_CONFIG.tileUrl, { attribution: MAP_CONFIG.attribution, maxZoom: MAP_CONFIG.maxZoom }).addTo(map)
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    map.setView(...WORLD_VIEW)
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(divRef.current)
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; layerRef.current = null; markerRefs.current.clear() }
  }, [scrollWheelZoom])

  // マーカーの作成。地点の組み合わせが変わったときだけ全体表示し直す
  const markerKey = markers.map((m) => `${m.id}:${m.lat}:${m.lon}:${m.color}`).join('|')
  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    layer.clearLayers()
    markerRefs.current.clear()
    for (const m of markersRef.current) {
      const marker = L.circleMarker([m.lat, m.lon], { radius: 7, color: '#ffffff', weight: 2, fillColor: m.color, fillOpacity: 0.9 })
      const label = document.createElement('span')
      label.textContent = m.label
      marker.bindTooltip(label, { direction: 'top', offset: [0, -6] })
      marker.on('click', () => onSelectRef.current?.(m.id))
      marker.addTo(layer)
      markerRefs.current.set(m.id, marker)
    }
    fitAll()
  }, [markerKey])

  // 選択中のマーカーを大きく表示する
  useEffect(() => {
    for (const [id, marker] of markerRefs.current) {
      const sel = id === selectedId
      marker.setStyle({ radius: sel ? 11 : 7, weight: sel ? 3 : 2, color: sel ? '#f59e0b' : '#ffffff' })
      if (sel) marker.bringToFront()
    }
  }, [selectedId, markerKey])

  return <div ref={divRef} className={className} role="region" aria-label={ariaLabel} />
})
