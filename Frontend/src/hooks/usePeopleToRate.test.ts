import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { RateablePerson, Rating } from '../lib/ratings'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { usePeopleToRate } from './usePeopleToRate'

const amy: RateablePerson = { user_id: 'u2', username: 'amy', role: 'rider', my_rating: null }
const jo: RateablePerson = { user_id: 'u3', username: 'jo', role: 'rider', my_rating: null }
const rating: Rating = {
  id: 'g1',
  ride_id: 'r1',
  rater_id: 'u1',
  ratee_id: 'u2',
  ratee_role: 'rider',
  stars: 5,
  comment: null,
  created_at: '2026-11-10T09:00:00Z',
  updated_at: '2026-11-10T09:00:00Z',
}

beforeEach(() => {
  failOnConsoleError()
})

describe('usePeopleToRate', () => {
  it('loads everyone the user can rate', async () => {
    mockFetch({ 'GET /api/rides/r1/ratings/people': jsonResponse(200, [amy, jo]) })
    const { result } = renderHook(() => usePeopleToRate('r1'))
    expect(result.current).toMatchObject({ people: [], loading: true, error: '' })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.people).toEqual([amy, jo])
    expect(result.current.error).toBe('')
  })

  it.each([
    [403, 'You can rate people here once you are on this ride.'],
    [404, 'This ride no longer exists.'],
    [500, "Couldn't load who you can rate. Try again later."],
  ])('shows a message for status %i', async (status, message) => {
    mockFetch({ 'GET /api/rides/r1/ratings/people': jsonResponse(status, {}) })
    const { result } = renderHook(() => usePeopleToRate('r1'))
    await waitFor(() => expect(result.current.error).toBe(message))
    expect(result.current.people).toEqual([])
    expect(result.current.loading).toBe(false)
  })

  it('shows the fallback message when the server cannot be reached', async () => {
    mockFetch({
      'GET /api/rides/r1/ratings/people': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const { result } = renderHook(() => usePeopleToRate('r1'))
    await waitFor(() => expect(result.current.error).toBe("Couldn't load who you can rate. Try again later."))
  })

  it('puts a saved rating on the matching person only', async () => {
    mockFetch({ 'GET /api/rides/r1/ratings/people': jsonResponse(200, [amy, jo]) })
    const { result } = renderHook(() => usePeopleToRate('r1'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.replaceRating(rating))

    expect(result.current.people).toEqual([{ ...amy, my_rating: rating }, jo])
  })

  it('ignores a saved rating that comes before the list', async () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/rides/r1/ratings/people': () => answer.promise })
    const { result } = renderHook(() => usePeopleToRate('r1'))

    act(() => result.current.replaceRating(rating))
    expect(result.current.loading).toBe(true)

    answer.resolve(jsonResponse(200, [amy]))
    await waitFor(() => expect(result.current.people).toEqual([amy]))
  })

  it('reloads for a new ride and hides the old list meanwhile', async () => {
    const second = deferred<Response>()
    mockFetch({
      'GET /api/rides/r1/ratings/people': jsonResponse(200, [amy]),
      'GET /api/rides/r2/ratings/people': () => second.promise,
    })
    const { result, rerender } = renderHook(({ rideId }) => usePeopleToRate(rideId), { initialProps: { rideId: 'r1' } })
    await waitFor(() => expect(result.current.people).toEqual([amy]))

    rerender({ rideId: 'r2' })
    expect(result.current).toMatchObject({ people: [], loading: true })

    second.resolve(jsonResponse(200, [jo]))
    await waitFor(() => expect(result.current.people).toEqual([jo]))
  })

  it('ignores the old ride when its list arrives late', async () => {
    const first = deferred<Response>()
    mockFetch({
      'GET /api/rides/r1/ratings/people': () => first.promise,
      'GET /api/rides/r2/ratings/people': jsonResponse(200, [jo]),
    })
    const { result, rerender } = renderHook(({ rideId }) => usePeopleToRate(rideId), { initialProps: { rideId: 'r1' } })
    rerender({ rideId: 'r2' })
    await waitFor(() => expect(result.current.people).toEqual([jo]))

    first.resolve(jsonResponse(200, [amy]))
    await act(async () => {})
    expect(result.current.people).toEqual([jo])
  })
})
