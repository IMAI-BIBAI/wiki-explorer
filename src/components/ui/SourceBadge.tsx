import { SOURCES, type SourceId } from '../../config/sources'

/** データの取得元を示すラベル（要件：データ取得元を区別できる） */
export function SourceBadge({ source, className = '' }: { source: SourceId; className?: string }) {
  const s = SOURCES[source]
  return (
    <span className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[11px] font-bold leading-none ${s.badge} ${className}`} title={`取得元：${s.label}（${s.content}）`}>
      {s.label}
    </span>
  )
}
