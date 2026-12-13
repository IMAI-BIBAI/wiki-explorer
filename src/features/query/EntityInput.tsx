import { useQuery } from '@tanstack/react-query'
import { Loader2, Search, X } from 'lucide-react'
import { useId, useState } from 'react'
import { API_CONFIG } from '../../config/apiConfig'
import { useDebounced } from '../../hooks/useUi'
import { searchEntities } from '../../services/wikidata/wikidata'
import type { WikiLang } from '../../types/models'

export interface EntityValue {
  qid: string
  label: string
}

/**
 * ウィキデータの項目を名前で探して選ぶ入力欄。
 * 自由入力の文字列は SPARQL に使わず、候補から選んだ QID だけを使う（要件 6.10）。
 */
export function EntityInput({ label, value, onChange, placeholder, lang, required }: {
  label: string
  value?: EntityValue
  onChange: (v: EntityValue | undefined) => void
  placeholder?: string
  lang: WikiLang
  required?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const q = useDebounced(text.trim(), API_CONFIG.suggestDebounceMs)
  const candidates = useQuery({
    queryKey: ['wd-search', lang, q],
    queryFn: ({ signal }) => searchEntities(q, lang, signal),
    enabled: open && q.length >= 1,
    staleTime: API_CONFIG.cacheMs,
    retry: false,
  })

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-bold">
        {label}{required && <span className="ml-1 text-xs font-normal text-rose-600">必須</span>}
      </label>
      {value ? (
        <div className="flex min-h-11 items-center gap-2 rounded-lg border border-brand-600/40 bg-brand-50 px-3 py-2 text-sm dark:bg-brand-600/15">
          <span className="min-w-0 flex-1 truncate font-bold">{value.label}</span>
          <span className="text-xs text-slate-500">{value.qid}</span>
          <button type="button" onClick={() => { onChange(undefined); setText('') }} aria-label={`${label}の選択を解除`}
            className="-my-1 -mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-white dark:hover:bg-white/10"><X size={16} /></button>
        </div>
      ) : (
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <input
            id={id}
            type="text"
            value={text}
            placeholder={placeholder ?? '名前を入力して候補から選ぶ'}
            autoComplete="off"
            role="combobox"
            aria-expanded={open && !!candidates.data?.length}
            aria-controls={`${id}-list`}
            onChange={(e) => { setText(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm dark:border-white/15 dark:bg-[#0f1830]"
          />
          {candidates.isFetching && <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-500 dark:text-slate-400" aria-hidden="true" />}
        </div>
      )}
      {!value && open && q.length >= 1 && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-[#111a30]">
          {candidates.isError && <li className="px-3 py-2 text-xs text-amber-700">候補を取得できませんでした</li>}
          {candidates.data?.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">候補が見つかりません</li>}
          {candidates.data?.map((c) => (
            <li key={c.qid} role="option" aria-selected="false">
              <button type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onChange({ qid: c.qid, label: c.label ?? c.qid }); setOpen(false); setText('') }}
                className="block w-full px-3 py-1.5 text-left hover:bg-brand-50 dark:hover:bg-brand-600/15">
                <span className="text-sm font-bold">{c.label ?? c.qid}</span>
                <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">{c.qid}</span>
                {c.description && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{c.description}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
