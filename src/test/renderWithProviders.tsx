// Test-only helper: fast refresh never loads it, so mixing exports is harmless.
/* eslint-disable react-refresh/only-export-components */
import type { ReactElement, ReactNode } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ToastProvider } from '../components/ui/Toast'
import { ImportTrackerProvider } from '../features/sonarr/components/ImportTrackerProvider'

export function LocationDisplay() {
  const location = useLocation()
  return <div data-testid='location' hidden>{`${location.pathname}${location.search}`}</div>
}

interface Options {
  route?: string
  path?: string
  queryClient?: QueryClient
  /** Entries visited before `route`, so back navigation has somewhere to go. */
  history?: string[]
}

export function createTestQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
}

/**
 * Same provider tree as App (query client + toasts + import tracker) plus a memory router, so
 * pages render the way they do in production.
 * @example renderWithProviders(<MangasListPage />, { route: '/mangas/list?q=one' })
 */
export function renderWithProviders(ui: ReactElement, { route = '/', path = '*', queryClient, history = [] }: Options = {}) {
  const client = queryClient ?? createTestQueryClient()
  const tree = (children: ReactNode) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ImportTrackerProvider>
          <MemoryRouter initialEntries={[...history, route]} initialIndex={history.length}>
            <Routes>
              <Route path={path} element={children} />
            </Routes>
            <LocationDisplay />
          </MemoryRouter>
        </ImportTrackerProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
  return { ...render(tree(ui)), queryClient: client }
}
