import { ArrowRight, Clock, Compass, Sparkles, Star } from 'lucide-react'
import { Link } from 'react-router'
import { entityPath, searchPath } from '../app/paths'
import { CategoryIcon, CategoryBadge } from '../components/ui/CategoryIcon'
import { SoonBadge } from '../components/ui/States'
import { CATEGORY_DISPLAY_ORDER, getCategory } from '../config/categories'
import { FEATURES } from '../config/features'
import themesFile from '../config/featured-themes.json'
import { SearchBox } from '../features/search/SearchBox'
import { useDocumentTitle } from '../hooks/useUi'
import { favoritesStore, historyStore, settingsStore, useStore } from '../storage/localStore'
import type { CategoryId } from '../types/models'

const themes = themesFile.themes as Array<{ id: string; title: string; description: string; category: CategoryId; keywords: string[] }>

export function HomePage() {
  useDocumentTitle(undefined)
  const { searchLang } = useStore(settingsStore)
  const history = useStore(historyStore)
  const favorites = useStore(favoritesStore)

  return (
    <div>
      {/* ヒーロー */}
      <section className="relative overflow-hidden bg-gradient-to-b from-navy-900 via-navy-800 to-[#1d4fa8] text-white">
        <HeroBackdrop />
        <div className="relative mx-auto max-w-4xl px-4 pb-14 pt-10 text-center sm:pt-14">
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
            <Compass size={14} aria-hidden="true" /> ウィキペディア・ウィキデータの公開データで探索
          </p>
          <h1 className="text-[26px] font-bold leading-snug tracking-tight sm:text-4xl">
            世界の知識を、<span className="text-amber-300">つながり</span>で探索する
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-blue-100/90 sm:text-base">
            人物・企業・場所・歴史などを検索し、関連する情報を次々にたどれます。
          </p>
          <div className="mx-auto mt-7 max-w-3xl text-left">
            <SearchBox variant="hero" autoFocus />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="text-blue-200/80">例：</span>
            {['織田信長', '富士山', 'トヨタ自動車', 'アポロ11号', '源氏物語'].map((k) => (
              <Link key={k} to={entityPath('ja', k)} className="rounded-full bg-white/10 px-3 py-1 text-blue-50 transition-colors hover:bg-white/20">
                {k}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-[1400px] gap-5 px-3 py-6 sm:px-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          {/* カテゴリー */}
          <section className="panel p-4 sm:p-5" aria-labelledby="cat-h">
            <h2 id="cat-h" className="mb-3 text-lg font-bold">カテゴリーから探す</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-5">
              {CATEGORY_DISPLAY_ORDER.map((id) => (
                <li key={id}>
                  <Link
                    to={searchPath('', searchLang, id)}
                    className="group flex items-center gap-2.5 rounded-lg border border-slate-200 p-2.5 transition-all hover:-translate-y-0.5 hover:border-brand-500 hover:bg-brand-50 hover:shadow-md hover:shadow-brand-600/15 dark:border-white/10 dark:hover:border-brand-500 dark:hover:bg-brand-600/15"
                  >
                    <CategoryIcon id={id} size={34} />
                    <span className="text-sm font-medium group-hover:font-bold group-hover:text-brand-700 dark:group-hover:text-blue-200">{getCategory(id).label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {/* おすすめテーマ */}
          <section aria-labelledby="theme-h">
            <h2 id="theme-h" className="mb-3 flex items-center gap-2 text-lg font-bold">
              <Sparkles size={18} className="text-amber-500" aria-hidden="true" /> おすすめ探索テーマ
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {themes.map((t) => (
                <li key={t.id} className="panel flex flex-col p-4">
                  <div className="flex items-start gap-3">
                    <CategoryIcon id={t.category} size={42} />
                    <div className="min-w-0">
                      <h3 className="font-bold leading-snug">{t.title}</h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400">{t.description}</p>
                    </div>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {t.keywords.map((k) => (
                      <li key={k}>
                        <Link to={entityPath('ja', k)} className="chip bg-slate-100 py-1 text-[13px] text-slate-700 transition-colors hover:bg-brand-600 hover:text-white dark:bg-white/5 dark:text-slate-200 dark:hover:bg-brand-600">
                          {k}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>

          {/* 主要機能 */}
          <section className="panel p-4 sm:p-5" aria-labelledby="feat-h">
            <h2 id="feat-h" className="mb-3 text-lg font-bold">主な機能</h2>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {FEATURES.map((f) => {
                const inner = (
                  <>
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${f.stage === 0 ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400'}`}>
                      <f.icon size={20} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-bold">{f.label} {f.stage > 0 && <SoonBadge />}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{f.description}</span>
                    </span>
                  </>
                )
                return (
                  <li key={f.id}>
                    {f.stage === 0 && f.to ? (
                      <Link to={f.to} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-white/5">{inner}</Link>
                    ) : (
                      <div className="flex items-center gap-3 rounded-lg p-2 opacity-80" aria-disabled="true">{inner}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        </div>

        {/* 右カラム: 履歴・お気に入り */}
        <aside className="space-y-5">
          <section className="panel p-4" aria-labelledby="hist-h">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="hist-h" className="panel-title"><Clock size={15} aria-hidden="true" /> 最近の検索</h2>
              {history.length > 0 && <Link to="/history" className="link text-xs">すべて見る</Link>}
            </div>
            {history.length === 0 ? (
              <p className="py-2 text-sm text-slate-500 dark:text-slate-400">検索履歴はまだありません。</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {history.slice(0, 10).map((h) => (
                  <li key={`${h.lang}:${h.query}`}>
                    <Link to={searchPath(h.query, h.lang)} className="chip bg-slate-100 py-1 text-[13px] text-slate-700 hover:bg-brand-50 hover:text-brand-700 dark:bg-white/5 dark:text-slate-200">
                      {h.query}{h.lang === 'en' && <span className="text-[11px] text-slate-500 dark:text-slate-400">EN</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel p-4" aria-labelledby="fav-h">
            <div className="mb-2 flex items-center justify-between">
              <h2 id="fav-h" className="panel-title"><Star size={15} aria-hidden="true" /> お気に入り</h2>
              {favorites.length > 0 && <Link to="/favorites" className="link text-xs">すべて見る</Link>}
            </div>
            {favorites.length === 0 ? (
              <p className="py-2 text-sm text-slate-500 dark:text-slate-400">詳細画面の ☆ ボタンで登録できます。</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/5">
                {favorites.slice(0, 6).map((f) => (
                  <li key={f.key}>
                    <Link to={entityPath(f.lang, f.title)} className="flex items-center gap-2.5 py-2 hover:text-brand-700 dark:hover:text-brand-500">
                      <CategoryIcon id={f.category} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{f.title}</span>
                        {f.description && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{f.description}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel p-4 text-sm">
            <h2 className="panel-title mb-2">このサイトについて</h2>
            <p className="text-slate-600 dark:text-slate-300">
              表示する情報はすべて、閲覧時にウィキペディア等の公開APIから取得しています。画像はライセンスを確認できたものだけを表示します。
            </p>
            <Link to="/about" className="link mt-2 inline-flex items-center gap-1 text-sm">出典・利用条件 <ArrowRight size={14} aria-hidden="true" /></Link>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <CategoryBadge id="person" /><CategoryBadge id="organization" /><CategoryBadge id="place" /><CategoryBadge id="history" />
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

/** ヒーローの背景装飾（ノードと線の抽象パターン。実データではない） */
function HeroBackdrop() {
  const nodes = [
    [8, 30, 5], [18, 70, 4], [28, 20, 3], [72, 25, 4], [84, 62, 6], [92, 22, 3], [64, 80, 3], [40, 88, 2.5],
  ] as const
  const links = [[0, 1], [0, 2], [3, 4], [3, 5], [4, 6], [1, 7]] as const
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-30" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {links.map(([a, b], i) => (
        <line key={i} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="#93c5fd" strokeWidth="0.15" strokeDasharray="0.8 0.6" />
      ))}
      {nodes.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r * 0.35} fill={['#60a5fa', '#a78bfa', '#34d399', '#fb923c'][i % 4]} />
      ))}
    </svg>
  )
}
