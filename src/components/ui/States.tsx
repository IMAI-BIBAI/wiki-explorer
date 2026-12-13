import { AlertTriangle, RefreshCw, SearchX, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { ApiError } from '../../services/http/httpClient'

export function errorMessage(error: unknown): { title: string; detail: string; offline: boolean } {
  if (error instanceof ApiError) {
    switch (error.kind) {
      case 'offline':
        return { title: 'オフラインです', detail: 'インターネット接続を確認してから再度お試しください。', offline: true }
      case 'rate-limit':
        return { title: '提供元が混雑しています', detail: error.message, offline: false }
      case 'timeout':
        return { title: '応答がありません', detail: '提供元の応答に時間がかかっています。しばらくしてから再度お試しください。', offline: false }
      case 'network':
        return { title: '通信に失敗しました', detail: 'ネットワークの状態を確認して再度お試しください。', offline: false }
      default:
        return { title: 'データを取得できませんでした', detail: error.message, offline: false }
    }
  }
  return { title: 'エラーが発生しました', detail: '時間をおいて再度お試しください。', offline: false }
}

export function ErrorState({ error, onRetry, compact = false }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const m = errorMessage(error)
  const Icon = m.offline ? WifiOff : AlertTriangle
  return (
    <div role="alert" className={`flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100 ${compact ? 'p-3 text-sm' : 'p-4'}`}>
      <Icon className="mt-0.5 shrink-0" size={compact ? 16 : 20} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{m.title}</p>
        <p className="text-sm opacity-90">{m.detail}</p>
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-outline shrink-0 !min-h-8 !px-2.5 text-xs">
          <RefreshCw size={14} aria-hidden="true" /> 再試行
        </button>
      )}
    </div>
  )
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-slate-500 dark:text-slate-400">
      {icon ?? <SearchX size={36} className="text-slate-300 dark:text-slate-600" aria-hidden="true" />}
      <p className="font-bold text-slate-700 dark:text-slate-200">{title}</p>
      {children && <div className="max-w-md text-sm">{children}</div>}
    </div>
  )
}

export function SkeletonLines({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-3.5 rounded" style={{ width: `${100 - i * 12}%` }} />
      ))}
    </div>
  )
}

/** 準備中バッジ */
export function SoonBadge() {
  return <span className="chip bg-slate-200 text-[11px] text-slate-600 dark:bg-white/10 dark:text-slate-300">準備中</span>
}
