import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PendingRating } from '../lib/ratings'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { usePendingRatings } from './usePendingRatings'

const PENDING = 'GET /api/ratings/pending'

function person(rideId: string, userId: string, overrides: Partial<PendingRating> = {}): PendingRating {
  return {
    ride_id: rideId,
    departure_time: `2026-11-1${rideId.slice(-1)}T08:00:00Z`,
    user_id: userId,
    username: userId,
    role: 'rider',
    your_role: 'driver',
    ...overrides,
  }
}

// Newest ride first, as the backend sends it; r2's people are split around r1's.
const pending = [person('r2', 'amy'), person('r1', 'sam', { role: 'driver', your_role: 'rider' }), person('r2', 'jo')]

beforeEach(() => {
  failOnConsoleError()
})

describe('usePendingRatings', () => {
  it('is loading until the list arrives', async () => {
    const answer = deferred<Response>()
    mockFetch({ [PENDING]: () => answer.promise })
    const { result } = renderHook(() => usePendingRatings())
    expect(result.current).toMatchObject({ rides: [], loading: true, error: '' })

    answer.resolve(jsonResponse(200, []))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.rides).toEqual([])
  })

  it('groups people by ride in the order the backend sent them', async () => {
    mockFetch({ [PENDING]: jsonResponse(200, pending) })
    const { result } = renderHook(() => usePendingRatings())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.rides).toEqual([
      { rideId: 'r2', departureTime: '2026-11-12T08:00:00Z', yourRole: 'driver', people: [pending[0], pending[2]] },
      { rideId: 'r1', departureTime: '2026-11-11T08:00:00Z', yourRole: 'rider', people: [pending[1]] },
    ])
  })

  it('takes the ride time and role from the first person on the ride', async () => {
    mockFetch({
      [PENDING]: jsonResponse(200, [
        person('r1', 'amy'),
        person('r1', 'jo', { departure_time: '2000-01-01T00:00:00Z', your_role: 'rider' }),
      ]),
    })
    const { result } = renderHook(() => usePendingRatings())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.rides[0]).toMatchObject({ departureTime: '2026-11-11T08:00:00Z', yourRole: 'driver' })
  })

  it('takes someone off the list once rated, and drops a ride with nobody left', async () => {
    mockFetch({ [PENDING]: jsonResponse(200, pending) })
    const { result } = renderHook(() => usePendingRatings())
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.markRated('r2', 'amy'))
    expect(result.current.rides.map((ride) => [ride.rideId, ride.people.map((p) => p.user_id)])).toEqual([
      ['r1', ['sam']],
      ['r2', ['jo']],
    ])

    act(() => result.current.markRated('r1', 'sam'))
    expect(result.current.rides.map((ride) => ride.rideId)).toEqual(['r2'])
  })

  it('shows an error when the list cannot be loaded', async () => {
    mockFetch({ [PENDING]: jsonResponse(500, {}) })
    const { result } = renderHook(() => usePendingRatings())
    await waitFor(() =>
      expect(result.current.error).toBe("Couldn't load your rides to rate. Check that the server is running and try again."),
    )
    expect(result.current.loading).toBe(false)
    expect(result.current.rides).toEqual([])
  })

  it.each([
    ['list', () => jsonResponse(200, pending)],
    ['error', () => jsonResponse(500, {})],
  ])('ignores a %s that arrives after unmount', async (_, respond) => {
    const answer = deferred<Response>()
    mockFetch({ [PENDING]: () => answer.promise })
    const { result, unmount } = renderHook(() => usePendingRatings())
    unmount()

    answer.resolve(respond())
    await act(async () => {})
    expect(result.current).toMatchObject({ rides: [], loading: true, error: '' })
  })
})
