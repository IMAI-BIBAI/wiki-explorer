import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router'
import { searchPath } from '../../app/paths'
import type { EntityProperty, WikiLang } from '../../types/models'
import { formatWikiTime } from '../../utils/date'
import { safeExternalUrl } from '../../utils/sanitize'

function formatNumber(n: number): string {
  return n.toLocaleString('ja-JP', { maximumFractionDigits: 2 })
}

/** 属性値 1 件の表示。値がない・解釈できない場合の補完はしない */
export function PropertyValueView({ prop, lang }: { prop: EntityProperty; lang: WikiLang }) {
  const v = prop.value
  switch (v.type) {
    case 'entity':
      return v.label
        ? <Link to={searchPath(v.label, lang)} className="link">{v.label}</Link>
        : <span className="text-slate-500 dark:text-slate-400">名称未取得（{v.qid}）</span>
    case 'time':
      return <span>{formatWikiTime(v.time)}</span>
    case 'quantity': {
      const unit = v.unitQid ? v.unitLabel ?? `単位 ${v.unitQid}` : ''
      return (
        <span>
          {formatNumber(v.amount)}
          {unit && <span className="ml-0.5">{unit}</span>}
          {prop.pointInTime && <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">（{formatWikiTime(prop.pointInTime)}時点）</span>}
        </span>
      )
    }
    case 'coordinate': {
      const lat = `${Math.abs(v.lat).toFixed(4)}°${v.lat >= 0 ? 'N' : 'S'}`
      const lon = `${Math.abs(v.lon).toFixed(4)}°${v.lon >= 0 ? 'E' : 'W'}`
      return (
        <a className="link inline-flex items-center gap-0.5" target="_blank" rel="noopener noreferrer"
          href={`https://www.openstreetmap.org/?mlat=${v.lat}&mlon=${v.lon}#map=12/${v.lat}/${v.lon}`}>
          {lat}, {lon} <ExternalLink size={11} aria-label="（OpenStreetMap を新しいタブで開く）" />
        </a>
      )
    }
    case 'url': {
      const url = safeExternalUrl(v.value)
      if (!url) return <span className="text-slate-500 dark:text-slate-400">不正な URL</span>
      return (
        <a className="link inline-flex max-w-full items-center gap-0.5 break-all" href={url} target="_blank" rel="noopener noreferrer nofollow">
          {url.replace(/^https?:\/\//, '').replace(/\/$/, '')} <ExternalLink size={11} className="shrink-0" aria-hidden="true" />
        </a>
      )
    }
    case 'monolingual':
    case 'string':
      return <span>{v.value}</span>
  }
}
