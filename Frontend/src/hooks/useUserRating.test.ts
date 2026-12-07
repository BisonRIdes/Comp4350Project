import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRating } from '../lib/ratings'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { useUserRating } from './useUserRating'

const summary: UserRating = {
  user_id: 'u2',
  as_driver: { average: 4.5, count: 2 },
  as_rider: { average: null, count: 0 },
  recent_comments: [],
}

beforeEach(() => {
  failOnConsoleError()
})

describe('useUserRating', () => {
  it('loads the summary for both roles', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, summary) })
    const { result } = renderHook(() => useUserRating('u2'))
    expect(result.current).toEqual({ rating: null, loading: true, error: '' })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current).toEqual({ rating: summary, loading: false, error: '' })
  })

  it('shows an error when it cannot load', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(500, {}) })
    const { result } = renderHook(() => useUserRating('u2', 'rider'))
    await waitFor(() => expect(result.current.error).toBe("Couldn't load ratings. Try again later."))
    expect(result.current.rating).toBeNull()
  })

  it('reloads for a different role and hides the last one meanwhile', async () => {
    const driverOnly = deferred<Response>()
    const fetchMock = mockFetch({
      'GET /api/users/u2/rating': jsonResponse(200, summary),
      'GET /api/users/u2/rating?role=driver': () => driverOnly.promise,
    })
    const { result, rerender } = renderHook(({ role }) => useUserRating('u2', role), {
      initialProps: { role: undefined as 'driver' | undefined },
    })
    await waitFor(() => expect(result.current.rating).toEqual(summary))

    rerender({ role: 'driver' })
    expect(result.current).toEqual({ rating: null, loading: true, error: '' })

    driverOnly.resolve(jsonResponse(200, { ...summary, recent_comments: [] }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/users/u2/rating', '/api/users/u2/rating?role=driver'])
  })

  it('ignores a summary that arrives after unmount', async () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/users/u2/rating': () => answer.promise })
    const { result, unmount } = renderHook(() => useUserRating('u2'))
    unmount()
    answer.resolve(jsonResponse(200, summary))
    await act(async () => {})
    expect(result.current.loading).toBe(true)
  })
})
