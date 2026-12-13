import { Printer } from 'lucide-react'

/**
 * ブラウザの印刷機能で印刷・PDF に保存する（要件 6.13「PDF はブラウザの印刷機能を基本とする」）。
 * 印刷時はヘッダー・操作ボタンを隠し、ページの URL・印刷日時・出典を書き足す（AppShell の PrintInfo と index.css）。
 */
export function PrintButton({ className = 'btn-outline', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <button type="button" className={`${className} ${compact ? '!min-h-9 text-sm' : ''}`} onClick={() => window.print()}
      title="ブラウザの印刷機能で印刷します。印刷先に「PDF に保存」を選ぶと PDF になります">
      <Printer size={compact ? 15 : 16} aria-hidden="true" /> 印刷・PDF
    </button>
  )
}
