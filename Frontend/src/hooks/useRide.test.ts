import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { RideOut } from '../lib/rides'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { useRide } from './useRide'

const raw: RideOut = {
  id: 'r1',
  driver_id: 'u2',
  driver_username: 'bison',
  departure_time: '2030-01-01T08:00:00Z',
  seats: 3,
  seats_left: 2,
  origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
}

beforeEach(() => {
  failOnConsoleError()
})

describe('useRide', () => {
  it('loads the ride and where it starts', async () => {
    mockFetch({ 'GET /api/rides/r1': jsonResponse(200, raw) })
    const { result } = renderHook(() => useRide('r1'))
    expect(result.current).toEqual({ ride: null, origin: null, loading: true, error: '' })

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.ride?.id).toBe('r1')
    expect(result.current.origin).toEqual([-97.2, 49.9])
    expect(result.current.error).toBe('')
  })

  it('has no origin when the ride has no start point', async () => {
    mockFetch({ 'GET /api/rides/r1': jsonResponse(200, { ...raw, origin_point: undefined }) })
    const { result } = renderHook(() => useRide('r1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.ride?.id).toBe('r1')
    expect(result.current.origin).toBeNull()
  })

  it.each([
    [404, "This ride doesn't exist anymore."],
    [500, "Couldn't load this ride. Try again."],
  ])('shows a message for status %i', async (status, message) => {
    mockFetch({ 'GET /api/rides/r1': jsonResponse(status, {}) })
    const { result } = renderHook(() => useRide('r1'))
    await waitFor(() => expect(result.current.error).toBe(message))
    expect(result.current.ride).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('shows a message when the server cannot be reached', async () => {
    mockFetch({
      'GET /api/rides/r1': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const { result } = renderHook(() => useRide('r1'))
    await waitFor(() =>
      expect(result.current.error).toBe("Couldn't load this ride. Check that the server is running and try again."),
    )
  })

  it("never shows the last ride's data for a new id", async () => {
    const second = deferred<Response>()
    mockFetch({ 'GET /api/rides/r1': jsonResponse(200, raw), 'GET /api/rides/r2': () => second.promise })
    const { result, rerender } = renderHook(({ id }) => useRide(id), { initialProps: { id: 'r1' } })
    await waitFor(() => expect(result.current.ride?.id).toBe('r1'))

    rerender({ id: 'r2' })
    expect(result.current).toEqual({ ride: null, origin: null, loading: true, error: '' })

    second.resolve(jsonResponse(200, { ...raw, id: 'r2' }))
    await waitFor(() => expect(result.current.ride?.id).toBe('r2'))
  })

  it('ignores an answer that arrives after unmount', async () => {
    const answer = deferred<Response>()
    const fetchMock = mockFetch({ 'GET /api/rides/r1': () => answer.promise })
    const { result, unmount } = renderHook(() => useRide('r1'))
    unmount()

    answer.resolve(jsonResponse(200, raw))
    await answer.promise
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.loading).toBe(true)
  })
})
