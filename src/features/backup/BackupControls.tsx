import { Download, FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { buildBackup, mergeFavorites, parseBackup } from '../../storage/backup'
import { favoritesStore, settingsStore } from '../../storage/localStore'
import { dateStamp, downloadJson, readTextFile } from '../../utils/download'

/** お気に入り・設定の JSON バックアップ（書き出し・読み込み） */
export function BackupControls({ compact = false }: { compact?: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  const exportFile = () => {
    downloadJson(`wiki-explorer-backup_${dateStamp()}.json`, buildBackup(settingsStore.read(), favoritesStore.read()))
    setMessage({ ok: true, text: `お気に入り ${favoritesStore.read().length} 件と設定を書き出しました` })
  }

  const importFile = async (file: File | undefined) => {
    setMessage(undefined)
    if (!file) return
    try {
      const r = parseBackup(await readTextFile(file))
      if (!r.ok) { setMessage({ ok: false, text: `読み込めませんでした：${r.error}` }); return }
      const applySettings = !!r.settings && window.confirm('ファイルに含まれる設定（表示テーマ・検索言語・履歴の保存）を、今の設定の代わりに使いますか？\n「キャンセル」を押すと、お気に入りだけを読み込みます。')
      const merged = mergeFavorites(favoritesStore.read(), r.favorites)
      const saved = favoritesStore.write(merged.list)
      if (applySettings && r.settings) settingsStore.write(r.settings)
      if (!saved.ok) { setMessage({ ok: false, text: 'ブラウザに保存できませんでした（容量不足・プライベートモードなど）' }); return }
      const parts = [`お気に入りを ${merged.added} 件追加しました`]
      if (r.favorites.length - merged.added > 0) parts.push(`登録済みの ${r.favorites.length - merged.added} 件は二重に登録していません${merged.memoAdded ? `（うち ${merged.memoAdded} 件にメモを追加）` : ''}`)
      if (r.skipped) parts.push(`形式が正しくない ${r.skipped} 件は読み込んでいません`)
      if (applySettings) parts.push('設定を読み込みました')
      setMessage({ ok: true, text: parts.join('。') })
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`btn-outline ${compact ? '!min-h-9 text-sm' : ''}`} onClick={exportFile}>
          <Download size={16} aria-hidden="true" /> JSON で書き出す
        </button>
        <button type="button" className={`btn-outline ${compact ? '!min-h-9 text-sm' : ''}`} onClick={() => fileRef.current?.click()}>
          <FileUp size={16} aria-hidden="true" /> JSON を読み込む
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="バックアップの JSON ファイル" onChange={(e) => importFile(e.target.files?.[0])} />
      </div>
      {message && (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>{message.text}</p>
      )}
    </div>
  )
}
