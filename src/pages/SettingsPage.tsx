import { Monitor, Moon, Sun, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BackupControls } from '../features/backup/BackupControls'
import { useDocumentTitle } from '../hooks/useUi'
import { clearPersistedQueries } from '../storage/queryPersister'
import { clearAllData, historyStore, settingsStore, updateSettings, useStore } from '../storage/localStore'
import type { ThemeSetting } from '../types/models'

export function SettingsPage() {
  useDocumentTitle('設定')
  const s = useStore(settingsStore)
  const queryClient = useQueryClient()
  const [done, setDone] = useState('')

  const themes: Array<{ v: ThemeSetting; label: string; icon: typeof Sun }> = [
    { v: 'system', label: '端末の設定に合わせる', icon: Monitor },
    { v: 'light', label: 'ライト', icon: Sun },
    { v: 'dark', label: 'ダーク', icon: Moon },
  ]

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-3 py-6 sm:px-5">
      <h1 className="text-2xl font-bold">設定</h1>

      <section className="panel p-5">
        <h2 className="mb-3 font-bold">表示テーマ</h2>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="表示テーマ">
          {themes.map(({ v, label, icon: Icon }) => (
            <button key={v} type="button" role="radio" aria-checked={s.theme === v} onClick={() => updateSettings({ theme: v })}
              className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-medium ${s.theme === v ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-blue-200' : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'}`}>
              <Icon size={18} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="mb-3 font-bold">検索</h2>
        <label className="flex items-center justify-between gap-3 py-1">
          <span>
            <span className="block text-sm font-medium">既定の検索言語</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">検索ボックスで最初に選ばれるウィキペディアの言語</span>
          </span>
          <select value={s.searchLang} onChange={(e) => updateSettings({ searchLang: e.target.value as 'ja' | 'en' })}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0f1830]">
            <option value="ja">日本語版</option>
            <option value="en">英語版</option>
          </select>
        </label>
        <label className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-white/5">
          <span>
            <span className="block text-sm font-medium">検索履歴を保存する</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">履歴はこのブラウザ内にだけ保存されます</span>
          </span>
          <input type="checkbox" checked={s.historyEnabled} onChange={(e) => updateSettings({ historyEnabled: e.target.checked })} className="h-5 w-5 accent-brand-600" />
        </label>
      </section>

      <section className="panel p-5">
        <h2 className="mb-1 font-bold">バックアップ（JSON）</h2>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          お気に入り（メモを含む）と設定を JSON ファイルに書き出し、別のブラウザや端末で読み込めます。読み込んだお気に入りは今のお気に入りに追加され、同じ記事は二重に登録されません。
          知識マップは知識マップの画面からマップごとに書き出せます。
        </p>
        <BackupControls />
      </section>

      <section className="panel p-5">
        <h2 className="mb-1 font-bold">保存データの削除</h2>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          このブラウザに保存した設定・検索履歴・お気に入り（{useStore(historyStore).length} 件の履歴を含む）・知識マップと、取得データの一時保存をすべて削除します。元に戻せません。
          知識マップを残したい場合は、先に知識マップの画面で JSON に書き出してください。
        </p>
        <button type="button" className="btn bg-red-600 text-white hover:bg-red-700"
          onClick={async () => {
            if (!window.confirm('保存データ（知識マップを含む）をすべて削除します。よろしいですか？')) return
            clearAllData()
            queryClient.clear()
            try {
              await clearPersistedQueries()
              const { clearMaps } = await import('../storage/mapStore')
              await clearMaps()
              setDone('保存データをすべて削除しました')
            } catch (e) {
              setDone(`設定・履歴は削除しましたが、知識マップを削除できませんでした：${(e as Error).message}`)
            }
          }}>
          <Trash2 size={16} aria-hidden="true" /> すべて削除
        </button>
        <p role="status" className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">{done}</p>
      </section>
    </div>
  )
}
