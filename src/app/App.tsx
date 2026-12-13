import { QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import { createHashRouter, RouterProvider } from 'react-router'
import { AppShell } from '../components/layout/AppShell'
import { API_CONFIG } from '../config/apiConfig'
import { ApiError } from '../services/http/httpClient'
import { shouldPersistQuery } from '../storage/queryPersistPolicy'
import { idbPersister } from '../storage/queryPersister'
import { AboutPage } from '../pages/AboutPage'
import { EntityPage } from '../pages/EntityPage'
import { HomePage } from '../pages/HomePage'
import { FavoritesPage, HistoryPage, NotFoundPage } from '../pages/ListPages'
import { SearchPage } from '../pages/SearchPage'
import { SettingsPage } from '../pages/SettingsPage'

// 相関図（Cytoscape.js）は大きいので、開いたときに読み込む
const GraphPage = lazy(() => import('../pages/GraphPage'))
// 条件検索（テンプレート・SPARQL 組み立て）も開いたときに読み込む
const QueryPage = lazy(() => import('../pages/QueryPage'))
// 年表・地図（Leaflet）も開いたときに読み込む
const TimelinePage = lazy(() => import('../pages/TimelinePage'))
const MapPage = lazy(() => import('../pages/MapPage'))
// 比較・ランキング（Chart.js はグラフを表示するときにさらに読み込む）
const ComparePage = lazy(() => import('../pages/ComparePage'))
const RankingPage = lazy(() => import('../pages/RankingPage'))
// 知識マップ（Cytoscape.js・Dexie は開いたときに読み込む）
const KnowledgeMapsPage = lazy(() => import('../pages/KnowledgeMapsPage'))
const KnowledgeMapEditorPage = lazy(() => import('../pages/KnowledgeMapEditorPage'))
// 横断検索（複数の情報源）
const SourcesPage = lazy(() => import('../pages/SourcesPage'))

function PageLoading() {
  return <p className="px-4 py-16 text-center text-sm text-slate-500">読み込み中…</p>
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 通信の再試行は httpClient 側で 1 回行うため、ここでは利用制限・オフライン以外を 1 回だけ再試行する
      retry: (count, error) => count < 1 && !(error instanceof ApiError && (error.kind === 'rate-limit' || error.kind === 'offline')),
      refetchOnWindowFocus: false,
    },
  },
})

// 取得データを IndexedDB に一時保存し、再読み込みしても 24 時間は再利用する（要件 14.2）。
// 成功した結果のうち、一部の取得に失敗していないものだけを保存する。新しい版を公開すると捨てる。
const persistOptions = {
  persister: idbPersister,
  maxAge: API_CONFIG.cacheMs,
  buster: __BUILD_ID__,
  dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery, shouldDehydrateMutation: () => false },
}

// HashRouter（/#/...）: GitHub Pages で再読み込みしても 404 にならない
const router = createHashRouter([
  {
    element: <AppShell />,
    errorElement: <Crash />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/search', element: <SearchPage /> },
      { path: '/wiki/:lang/:title', element: <EntityPage /> },
      { path: '/graph/:lang/:title', element: <Suspense fallback={<PageLoading />}><GraphPage /></Suspense> },
      { path: '/timeline/:lang/:title', element: <Suspense fallback={<PageLoading />}><TimelinePage /></Suspense> },
      { path: '/map/:lang/:title', element: <Suspense fallback={<PageLoading />}><MapPage /></Suspense> },
      { path: '/compare', element: <Suspense fallback={<PageLoading />}><ComparePage /></Suspense> },
      { path: '/ranking', element: <Suspense fallback={<PageLoading />}><RankingPage /></Suspense> },
      { path: '/knowledge-maps', element: <Suspense fallback={<PageLoading />}><KnowledgeMapsPage /></Suspense> },
      { path: '/knowledge-maps/:id', element: <Suspense fallback={<PageLoading />}><KnowledgeMapEditorPage /></Suspense> },
      { path: '/sources', element: <Suspense fallback={<PageLoading />}><SourcesPage /></Suspense> },
      { path: '/query', element: <Suspense fallback={<PageLoading />}><QueryPage /></Suspense> },
      { path: '/favorites', element: <FavoritesPage /> },
      { path: '/history', element: <HistoryPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export function App() {
  return (
    <ErrorBoundary>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <RouterProvider router={router} />
      </PersistQueryClientProvider>
    </ErrorBoundary>
  )
}

function Crash() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-xl font-bold">画面の表示中に問題が発生しました</h1>
      <p className="mt-2 text-sm text-slate-500">ページを再読み込みするか、ホームに戻ってください。</p>
      <a href="#/" className="btn-primary mt-4">ホームに戻る</a>
    </div>
  )
}

/** 予期しないエラーでサイト全体が真っ白にならないようにする */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <Crash /> : this.props.children }
}
