import { act, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UPDATES_POLL_MS } from '../constants'
import { useUpdates } from '../hooks/useUpdates'
import { logout } from '../lib/auth'
import type { RideRequestDetails } from '../lib/rideRequests'
import { readSeenDecisions, writeSeenDecisions } from '../lib/seenDecisions'
import { failOnConsoleError, jsonResponse, mockFetch, signIn, testUser } from '../test/utils'
import { UpdatesProvider } from './UpdatesProvider'

const ROUTE = 'GET /api/updates'

const request = (id: string, status: RideRequestDetails['status']) => ({ id, status }) as RideRequestDetails
const waiting = request('p1', 'pending')
const accepted = request('a1', 'accepted')
const declined = request('d1', 'declined')

const ids = (requests: RideRequestDetails[]) => requests.map((r) => r.id).join(',') || 'none'

// Shows what the provider shares, with buttons for its actions.
function Consumer() {
  const updates = useUpdates()
  return (
    <div>
      <p>loading: {String(updates.loading)}</p>
      <p>error: {updates.error || 'none'}</p>
      <p>pending: {ids(updates.pendingRequests)}</p>
      <p>answers: {ids(updates.requestUpdates)}</p>
      <p>unread: {ids(updates.unreadDecisions)}</p>
      <p>new: {updates.newDecisionIds.join(',') || 'none'}</p>
      <button onClick={updates.markDecisionsSeen}>mark seen</button>
      <button onClick={updates.clearNewDecisions}>clear new</button>
      <button onClick={() => updates.refresh()}>refresh</button>
      {/* Signing in or out always moves to another page, which is when the provider re-reads the user. */}
      <Link to="/other">navigate</Link>
    </div>
  )
}

function renderProvider() {
  return render(
    <MemoryRouter>
      <UpdatesProvider>
        <Routes>
          <Route path="*" element={<Consumer />} />
        </Routes>
      </UpdatesProvider>
    </MemoryRouter>,
  )
}

const flush = () => act(() => vi.advanceTimersByTimeAsync(0))
const click = (name: string) => act(() => screen.getByRole(name === 'navigate' ? 'link' : 'button', { name }).click())
const shows = (text: string) => expect(screen.getByText(text)).toBeInTheDocument()

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
}

beforeEach(() => {
  vi.useFakeTimers()
  failOnConsoleError()
})

afterEach(() => {
  vi.useRealTimers()
  delete (document as { hidden?: boolean }).hidden
})

describe('UpdatesProvider', () => {
  it('does nothing while signed out', async () => {
    const fetchMock = mockFetch({})
    renderProvider()
    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS * 2))

    shows('loading: false')
    shows('pending: none')
    expect(fetchMock).not.toHaveBeenCalled()

    await click('refresh')
    await click('mark seen')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fetches for a signed-in user and shares the result with children', async () => {
    signIn()
    mockFetch({ [ROUTE]: jsonResponse(200, { pending_requests: [waiting], request_updates: [accepted] }) })
    renderProvider()
    shows('loading: true')

    await flush()

    shows('loading: false')
    shows('error: none')
    shows('pending: p1')
    shows('answers: a1')
  })

  it('counts answers from before the first visit as already seen', async () => {
    signIn()
    mockFetch({ [ROUTE]: jsonResponse(200, { pending_requests: [], request_updates: [accepted] }) })
    renderProvider()
    await flush()

    shows('unread: none')
    expect(readSeenDecisions(testUser.id)).toEqual(['a1'])
  })

  it('marks new answers read and labels them new until cleared', async () => {
    signIn()
    writeSeenDecisions(testUser.id, ['a1'])
    mockFetch({ [ROUTE]: jsonResponse(200, { pending_requests: [], request_updates: [accepted, declined] }) })
    renderProvider()
    await flush()
    shows('unread: d1')

    await click('mark seen')
    shows('unread: none')
    shows('new: d1')
    expect(readSeenDecisions(testUser.id)).toEqual(['a1', 'd1'])

    // Nothing unread now, so a second look changes nothing.
    await click('mark seen')
    shows('new: d1')

    await click('clear new')
    shows('new: none')
  })

  it('adds to the new labels when more answers arrive while on the page', async () => {
    signIn()
    writeSeenDecisions(testUser.id, [])
    let answers = [accepted]
    mockFetch({ [ROUTE]: () => jsonResponse(200, { pending_requests: [], request_updates: answers }) })
    renderProvider()
    await flush()
    await click('mark seen')
    shows('new: a1')

    answers = [accepted, declined]
    await click('refresh')
    await flush()
    await click('mark seen')
    shows('new: a1,d1')
  })

  it('polls, skips while hidden, catches up when shown, and stops after unmount', async () => {
    signIn()
    const fetchMock = mockFetch({ [ROUTE]: jsonResponse(200, { pending_requests: [], request_updates: [] }) })
    const { unmount } = renderProvider()
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS))
    expect(fetchMock).toHaveBeenCalledTimes(2)

    setHidden(true)
    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(2)

    setHidden(false)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    unmount()
    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS * 3))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('keeps the last updates when a check fails', async () => {
    signIn()
    let status = 200
    mockFetch({ [ROUTE]: () => jsonResponse(status, { pending_requests: [waiting], request_updates: [] }) })
    renderProvider()
    await flush()

    status = 500
    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS))

    shows("error: Couldn't check for new requests. Trying again shortly.")
    shows('pending: p1')
  })

  it('shows an error with nothing loaded when the first check fails', async () => {
    signIn()
    mockFetch({ [ROUTE]: jsonResponse(500, {}) })
    renderProvider()
    await flush()

    shows('loading: false')
    shows("error: Couldn't check for new requests. Trying again shortly.")
    shows('pending: none')
  })

  it("never shows one user's updates to the next", async () => {
    signIn()
    let user = 'first'
    mockFetch({
      [ROUTE]: () =>
        user === 'first'
          ? jsonResponse(200, { pending_requests: [waiting], request_updates: [] })
          : jsonResponse(500, {}),
    })
    renderProvider()
    await flush()
    shows('pending: p1')

    logout()
    signIn({ ...testUser, id: 'u2' })
    user = 'second'
    await click('navigate')
    await flush()

    shows('pending: none')
    shows("error: Couldn't check for new requests. Trying again shortly.")
  })
})
