import { Loader2, Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { API_CONFIG } from '../../config/apiConfig'
import { useSuggestions } from '../../hooks/queries'
import { useDebounced } from '../../hooks/useUi'
import { addHistory, settingsStore, updateSettings, useStore } from '../../storage/localStore'
import type { WikiLang } from '../../types/models'
import { entityPath, searchPath } from '../../app/paths'

export function SearchBox({ variant = 'header', initialQuery = '', autoFocus = false }: {
  variant?: 'header' | 'hero'
  initialQuery?: string
  autoFocus?: boolean
}) {
  const navigate = useNavigate()
  const { searchLang: lang } = useStore(settingsStore)
  const [text, setText] = useState(initialQuery)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const debounced = useDebounced(text, API_CONFIG.suggestDebounceMs)
  const { data: suggestions = [], isFetching } = useSuggestions(lang, open ? debounced : '')
  const listId = useId()
  const rootRef = useRef<HTMLFormElement>(null)

  useEffect(() => setText(initialQuery), [initialQuery])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const showList = open && text.trim().length >= API_CONFIG.suggestMinChars && suggestions.length > 0

  const goSearch = (q: string) => {
    const query = q.trim()
    if (!query) return
    addHistory(query, lang)
    setOpen(false)
    navigate(searchPath(query, lang))
  }
  const goEntity = (title: string) => {
    addHistory(title, lang)
    setOpen(false)
    setText(title)
    navigate(entityPath(lang, title))
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (showList && active >= 0) goEntity(suggestions[active].title)
    else goSearch(text)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showList) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % suggestions.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1)) }
    else if (e.key === 'Escape') { setOpen(false); setActive(-1) }
  }

  const hero = variant === 'hero'

  return (
    <form ref={rootRef} role="search" onSubmit={onSubmit} className="relative w-full">
      <div
        className={`flex items-center gap-1 rounded-xl border bg-white text-slate-800 transition-shadow focus-within:ring-2 focus-within:ring-brand-500/60 dark:bg-[#0f1830] dark:text-slate-100 ${
          hero ? 'h-14 border-slate-200 pl-3 pr-1.5 shadow-lg shadow-navy-950/20 sm:pl-4 dark:border-white/10' : 'h-11 border-transparent pl-3 pr-1 md:h-10 dark:border-white/10'
        }`}
      >
        <Search size={hero ? 22 : 18} className="shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1) }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={lang === 'ja' ? '人物・企業・場所・出来事などを検索' : 'Search people, companies, places…'}
          aria-label="キーワード検索"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden ${hero ? 'px-2 text-lg' : 'px-1.5 text-[15px]'}`}
        />
        {isFetching && open && <Loader2 size={16} className="shrink-0 animate-spin text-slate-500 dark:text-slate-400" aria-label="候補を取得中" />}
        {text && (
          <button type="button" onClick={() => { setText(''); setOpen(false) }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10" aria-label="入力を消去">
            <X size={16} />
          </button>
        )}
        {/* 大きな検索欄では、スマートフォンだと入力欄が狭くなるため言語の切り替えを欄の下に出す */}
        <div className={hero ? 'hidden sm:block' : ''}><LangToggle lang={lang} compact={!hero} /></div>
        {hero && (
          <button type="submit" className="btn-primary ml-1 h-11 px-4 text-base sm:px-5">
            検索
          </button>
        )}
      </div>
      {hero && <div className="mt-2 flex justify-center sm:hidden"><LangToggle lang={lang} compact={false} onDark /></div>}

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="検索候補"
          className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-slate-800 shadow-xl dark:border-white/10 dark:bg-[#131d36] dark:text-slate-100"
        >
          {suggestions.map((s, i) => (
            <li
              key={s.title}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); goEntity(s.title) }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline gap-2 border-l-4 px-4 py-2 ${i === active ? 'border-brand-600 bg-brand-100 text-brand-900 dark:bg-brand-600/35 dark:text-white' : 'border-transparent'}`}
            >
              <Search size={14} className="shrink-0 self-center text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span className="font-medium">{s.title}</span>
              {s.description && <span className="truncate text-xs text-slate-500 dark:text-slate-400">{s.description}</span>}
            </li>
          ))}
          <li
            role="option"
            aria-selected={false}
            onMouseDown={(e) => { e.preventDefault(); goSearch(text) }}
            className="cursor-pointer border-t border-slate-100 px-4 py-2 text-sm text-brand-600 hover:bg-brand-50 dark:border-white/10 dark:text-brand-500 dark:hover:bg-white/5"
          >
            「{text.trim()}」を全文検索
          </li>
        </ul>
      )}
    </form>
  )
}

function LangToggle({ lang, compact, onDark = false }: { lang: WikiLang; compact: boolean; onDark?: boolean }) {
  return (
    <div className={`flex shrink-0 rounded-lg p-0.5 text-xs ${onDark ? 'bg-white/15' : 'bg-slate-100 dark:bg-white/10'}`} role="group" aria-label="検索するウィキペディアの言語">
      {(['ja', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => updateSettings({ searchLang: l })}
          aria-pressed={lang === l}
          className={`min-h-8 min-w-9 rounded-md font-bold transition-colors ${compact ? 'px-2' : 'px-2.5 py-1.5'} ${
            lang === l ? 'bg-white text-brand-700 shadow-sm dark:bg-brand-600 dark:text-white'
              : onDark ? 'text-blue-100 hover:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
          }`}
        >
          {l === 'ja' ? '日本語' : 'EN'}
        </button>
      ))}
    </div>
  )
}
