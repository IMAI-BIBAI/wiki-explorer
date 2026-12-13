import { LeafletMap } from './LeafletMap'

/** 詳細画面の小さな地図（この項目の座標だけ）。開いたときに Leaflet を読み込むため default export */
export default function MiniMap({ lat, lon, label }: { lat: number; lon: number; label: string }) {
  return (
    <LeafletMap
      markers={[{ id: 'self', lat, lon, label, color: '#ea580c' }]}
      scrollWheelZoom={false}
      className="h-48 w-full"
      ariaLabel={`「${label}」の位置の地図`}
    />
  )
}
