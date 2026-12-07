import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement, ReactNode } from 'react'
import { MemoryRouter, parsePath, Route, Routes } from 'react-router'
import { expect, onTestFinished, vi } from 'vitest'
import { ApiError } from '../lib/api'
import { UpdatesContext, type UpdatesState } from '../hooks/useUpdates'
import { saveSession, type CurrentUser } from '../lib/auth'
import { Landed } from './stubs'

export function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

type Answer = Response | ((init?: RequestInit) => Response | Promise<Response>)

// Stubs fetch and answers by 'METHOD url', e.g. { 'GET /api/rides': jsonResponse(200, []) }.
// A key without a query string also matches that URL with any query string.
// An unexpected request rejects (so the caller sees it) and also fails the test, because app code
// often catches fetch errors and would otherwise hide it.
export function mockFetch(routes: Record<string, Answer>) {
  const unexpected: string[] = []
  onTestFinished(() => {
    if (unexpected.length) throw new Error(`Unexpected fetch: ${unexpected.join(', ')}`)
  })

  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`
    const answer = routes[key] ?? routes[key.split('?')[0]]
    if (!answer) {
      unexpected.push(key)
      throw new Error(`Unexpected fetch: ${key}`)
    }
    // Clone so the same route can be answered more than once (a Response body can only be read once).
    return typeof answer === 'function' ? answer(init) : answer.clone()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// Renders ui at `route` inside a Route with `path`, so useParams works, e.g.
// renderWithRouter(<RideDetailsPage />, { path: '/rides/:rideId', route: '/rides/r1' }).
export function renderWithRouter(ui: ReactElement, { path = '/', route = path }: { path?: string; route?: string } = {}) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path={path} element={ui} />
      </Routes>
    </MemoryRouter>,
  )
}

export const testUser: CurrentUser = { id: 'u1', username: 'bison', email: 'bison@myumanitoba.ca', is_driver: false }

export function signIn(user: CurrentUser = testUser) {
  saveSession('test-token', user)
  return user
}

// Checks that a request helper rejected with an ApiError carrying the server's status and message.
export async function expectApiError(promise: Promise<unknown>, status: number, message: string) {
  const error = await promise.then(() => null, (e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status, message })
}

// Fails the test if anything logs to console.error, e.g. React's act() warnings. Call at the start of a test.
export function failOnConsoleError() {
  const errors: unknown[][] = []
  vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args))
  onTestFinished(() => {
    if (errors.length) throw new Error(`console.error was called:\n${errors.map((args) => args.join(' ')).join('\n')}`)
  })
}

// A promise the test resolves or rejects later, e.g. to answer a request after the hook unmounted.
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

// A stand-in for UpdatesProvider, so hooks that call useUpdates() need no polling or login.
export function stubUpdates(overrides: Partial<UpdatesState> = {}): UpdatesState {
  return {
    pendingRequests: [],
    requestUpdates: [],
    unreadDecisions: [],
    ratingsToRate: 0,
    newDecisionIds: [],
    loading: false,
    error: '',
    refresh: vi.fn().mockResolvedValue(undefined),
    markDecisionsSeen: vi.fn(),
    clearNewDecisions: vi.fn(),
    ...overrides,
  }
}

// A renderHook wrapper that provides `updates` (change it and rerender to simulate a new poll).
export function updatesWrapper(get: () => UpdatesState) {
  return ({ children }: { children: ReactNode }) => <UpdatesContext value={get()}>{children}</UpdatesContext>
}

// Fake timers that work with userEvent. Testing Library waits on a setTimeout(0) after each event and only
// moves fake clocks for a global `jest`, so without this shim every userEvent call hangs. Real timers
// come back when the test ends.
export function fakeTimersUser() {
  vi.useFakeTimers()
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) })
  onTestFinished(() => {
    vi.useRealTimers()
  })
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

// Renders a page at `route` inside a Route with `path`, with stub updates (for DashboardNavbar) and a
// catch-all route that prints "Now at <path>" once the page navigates elsewhere.
export function renderPage(
  ui: ReactElement,
  { path = '/', route = path, state, updates = stubUpdates() }: { path?: string; route?: string; state?: unknown; updates?: UpdatesState } = {},
) {
  return render(
    <UpdatesContext value={updates}>
      <MemoryRouter initialEntries={[{ ...parsePath(route), state }]}>
        <Routes>
          <Route path={path} element={ui} />
          <Route path="*" element={<Landed />} />
        </Routes>
      </MemoryRouter>
    </UpdatesContext>,
  )
}
