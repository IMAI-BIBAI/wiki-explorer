import { useEffect, useState, useSyncExternalStore } from 'react'
import { settingsStore, useStore } from '../storage/localStore'

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** 設定とOSの設定から <html class="dark"> を切り替える */
export function useApplyTheme(): 'light' | 'dark' {
  const { theme } = useStore(settingsStore)
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)')
  const resolved = theme === 'dark' || (theme === 'system' && prefersDark) ? 'dark' : 'light'
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    document.documentElement.style.colorScheme = resolved
  }, [resolved])
  return resolved
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb)
      window.addEventListener('offline', cb)
      return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb) }
    },
    () => navigator.onLine,
    () => true,
  )
}

export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    document.title = title ? `${title} | Wiki Explorer` : 'Wiki Explorer（知識探索サイト）'
  }, [title])
}
