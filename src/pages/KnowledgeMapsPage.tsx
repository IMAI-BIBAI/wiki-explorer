import { Download, FileUp, Info, Loader2, PenTool, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { knowledgeMapPath } from '../app/paths'
import { EmptyState } from '../components/ui/States'
import { createMap, exportMapFile, parseMapFile } from '../features/knowledge-map/model'
import { useDocumentTitle } from '../hooks/useUi'
import { deleteMap, getMap, listMaps, saveMap, type MapSummary } from '../storage/mapStore'
import { formatFetchedAt } from '../utils/date'
import { dateStamp, downloadJson, readTextFile, safeFileName } from '../utils/download'

// 保存済みの知識マップの一覧（S15）。

export default function KnowledgeMapsPage() {
  useDocumentTitle('知識マップ')
  const navigate = useNavigate()
  const [maps, setMaps] = useState<MapSummary[]>()
  const [error, setError] = useState<string>()
  const [message, setMessage] = useState<string>()
  const fileRef = useRef<HTMLInputElement>(null)

  const reload = useCallback(() => {
    listMaps().then(setMaps, (e: Error) => { setError(e.message); setMaps([]) })
  }, [])
  useEffect(reload, [reload])

  const create = async () => {
    const m = createMap()
    try { await saveMap(m); navigate(knowledgeMapPath(m.id)) } catch (e) { setError((e as Error).message) }
  }

  const importFile = async (file: File | undefined) => {
    setError(undefined); setMessage(undefined)
    if (!file) return
    try {
      const r = parseMapFile(await readTextFile(file))
      if (!r.ok) { setError(`読み込めませんでした：${r.error}`); return }
      await saveMap(r.map)
      setMessage(`「${r.map.title}」を読み込みました（項目 ${r.map.nodes.length} 件・関係線 ${r.map.edges.length} 本）`)
      reload()
    } catch (e) { setError((e as Error).message) } finally { if (fileRef.current) fileRef.current.value = '' }
  }

  const exportOne = async (id: string) => {
    const m = await getMap(id).catch(() => undefined)
    if (!m) { setError('マップを読み込めませんでした'); return }
    downloadJson(`${safeFileName(m.title, 'knowledge-map')}_${dateStamp()}.json`, exportMapFile(m))
  }

  const remove = async (s: MapSummary) => {
    if (!window.confirm(`「${s.title}」を削除しますか？元に戻せません。`)) return
    try { await deleteMap(s.id); reload() } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-3 py-6 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><PenTool size={22} className="text-brand-600" aria-hidden="true" /> 知識マップ</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">項目・メモ・関係線を自由に配置して、自分だけの関係図を作れます。マップはこのブラウザ内（IndexedDB）にだけ保存されます。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={create}><Plus size={16} aria-hidden="true" /> 新しいマップ</button>
          <button type="button" className="btn-outline" onClick={() => fileRef.current?.click()}><FileUp size={16} aria-hidden="true" /> JSONを読み込む</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="知識マップの JSON ファイル" onChange={(e) => importFile(e.target.files?.[0])} />
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">{message}</p>}

      <section className="panel" aria-label="保存済みのマップ">
        {!maps && <p className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" aria-hidden="true" /> 読み込み中…</p>}
        {maps && maps.length === 0 && (
          <EmptyState title="保存済みのマップはありません">
            「新しいマップ」から作るか、相関図の「知識マップにする」で、表示中の項目と関係を写して作れます。
          </EmptyState>
        )}
        {maps && maps.length > 0 && (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {maps.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link to={knowledgeMapPath(m.id)} className="link font-bold">{m.title || '（無題）'}</Link>
                  <p className="text-xs text-slate-500 dark:text-slate-400">項目 {m.nodeCount} 件・関係線 {m.edgeCount} 本・更新 {formatFetchedAt(m.updatedAt)}</p>
                </div>
                <button type="button" className="btn-ghost !min-h-9 !px-2 text-sm" onClick={() => exportOne(m.id)} aria-label={`「${m.title}」を JSON で書き出す`}><Download size={16} aria-hidden="true" /> JSON</button>
                <button type="button" className="btn-ghost !min-h-9 !px-2 text-sm text-red-600" onClick={() => remove(m)} aria-label={`「${m.title}」を削除`}><Trash2 size={16} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        ブラウザのデータを削除するとマップも消えます。別の端末へ移すときや控えを残すときは、JSON で書き出してください。
      </p>
    </div>
  )
}
