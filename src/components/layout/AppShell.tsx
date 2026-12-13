import { WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useApplyTheme, useOnline } from '../../hooks/useUi'
import { Header } from './Header'

export function AppShell() {
  const theme = useApplyTheme()
  const online = useOnline()
  const { pathname, search } = useLocation()

  // 画面遷移時は先頭へスクロール
  useEffect(() => { window.scrollTo(0, 0) }, [pathname, search])

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-white px-3 py-2 text-brand-700 focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
        本文へ移動
      </a>
      <Header theme={theme} />
      {!online && (
        <div role="status" className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-sm font-medium text-amber-950">
          <WifiOff size={16} aria-hidden="true" /> オフラインです。新しい情報は取得できません。
        </div>
      )}
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <PrintInfo />
      <Footer />
    </div>
  )
}

/**
 * 印刷・PDF のときだけ表示する情報（ページの URL・印刷日時・出典）。
 * 印刷するときはダークモードでも明るい配色にする（紙・PDF で読みやすくするため）。
 */
function PrintInfo() {
  // 印刷の直前（beforeprint）に更新する。PDF への保存で beforeprint が来ない場合に備えて表示した時刻も入れておく
  const [printedAt, setPrintedAt] = useState(() => new Date().toLocaleString('ja-JP'))
  useEffect(() => {
    let wasDark = false
    const before = () => {
      setPrintedAt(new Date().toLocaleString('ja-JP'))
      wasDark = document.documentElement.classList.contains('dark')
      document.documentElement.classList.remove('dark')
    }
    const after = () => { if (wasDark) document.documentElement.classList.add('dark') }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after) }
  }, [])
  return (
    <div className="print-only mx-auto mt-4 max-w-[1600px] border-t border-slate-300 px-4 pt-2 text-[10pt] text-slate-700">
      <p>Wiki Explorer で作成（印刷日時：{printedAt}）</p>
      <p className="break-all">ページ：{typeof window !== 'undefined' ? window.location.href : ''}</p>
      <p>
        データ出典：ウィキペディア（本文 CC BY-SA 4.0）・ウィキデータ（CC0）・ウィキメディア・コモンズ（画像ごとの作者・ライセンスはページ内に表示）。
        そのほかの情報源（世界銀行・Open Library・OpenAlex）はページ内の表示のとおりです。本サイトはウィキメディア財団の公式サイトではありません。
      </p>
    </div>
  )
}

function Footer() {
  return (
    <footer className="no-print border-t border-slate-200 bg-white text-xs text-slate-500 dark:border-white/10 dark:bg-[#0c1428] dark:text-slate-400">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p>
          データ出典：
          <a className="link" href="https://ja.wikipedia.org/" target="_blank" rel="noopener noreferrer">ウィキペディア</a>（本文 CC BY-SA 4.0）・
          <a className="link" href="https://www.wikidata.org/" target="_blank" rel="noopener noreferrer">ウィキデータ</a>（CC0）・
          <a className="link" href="https://commons.wikimedia.org/" target="_blank" rel="noopener noreferrer">ウィキメディア・コモンズ</a>（画像ごとに表示）
        </p>
        <p className="flex gap-3">
          <Link to="/about" className="link">サイト情報・利用条件</Link>
          <span>本サイトはウィキメディア財団の公式サイトではありません</span>
        </p>
      </div>
    </footer>
  )
}
