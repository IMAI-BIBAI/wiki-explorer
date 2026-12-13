import { History, Home, Moon, Settings, Star, Sun } from 'lucide-react'
import { Link, NavLink, useLocation, useSearchParams } from 'react-router'
import { SearchBox } from '../../features/search/SearchBox'
import { updateSettings } from '../../storage/localStore'
import { Logo } from './Logo'

const NAV = [
  { to: '/', label: 'ホーム', icon: Home, end: true },
  { to: '/favorites', label: 'お気に入り', icon: Star },
  { to: '/history', label: '検索履歴', icon: History },
  { to: '/settings', label: '設定', icon: Settings },
]

export function Header({ theme }: { theme: 'light' | 'dark' }) {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const isHome = pathname === '/'
  const q = pathname === '/search' ? params.get('q') ?? '' : ''

  return (
    <header className="no-print sticky top-0 z-30 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 text-white shadow-md shadow-navy-950/20">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-3 sm:gap-3 sm:px-5">
        <Link to="/" className="flex shrink-0 items-center gap-2 rounded-lg pr-1" aria-label="Wiki Explorer ホーム">
          <Logo />
          <span className="leading-tight max-[389px]:sr-only">
            <span className="block text-[17px] font-bold tracking-tight">Wiki Explorer</span>
            <span className="hidden text-[11px] font-medium text-blue-200/80 sm:block">知識探索サイト</span>
          </span>
        </Link>

        <div className={`mx-auto hidden w-full max-w-2xl md:block ${isHome ? 'md:invisible' : ''}`}>
          {!isHome && <SearchBox variant="header" initialQuery={q} />}
        </div>

        <nav aria-label="メインメニュー" className="ml-auto flex items-center gap-0.5 md:ml-0">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              className={({ isActive }) =>
                `flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors sm:px-2.5 ${
                  isActive ? 'bg-white/25 text-white shadow-[inset_0_-3px_0_#fbbf24]' : 'text-blue-100/85 hover:bg-white/15 hover:text-white'
                }`
              }
            >
              <Icon size={18} aria-hidden="true" />
              <span className="hidden xl:inline">{label}</span>
              <span className="sr-only xl:hidden">{label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
            className="ml-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-blue-100/85 hover:bg-white/10 hover:text-white"
            aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            title={theme === 'dark' ? 'ライトモード' : 'ダークモード'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </nav>
      </div>

      {!isHome && (
        <div className="px-3 pb-2.5 md:hidden">
          <SearchBox variant="header" initialQuery={q} />
        </div>
      )}
    </header>
  )
}
