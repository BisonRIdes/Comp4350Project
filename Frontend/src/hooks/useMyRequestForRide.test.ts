import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Place } from '../lib/places'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { useMyRequestForRide } from './useMyRequestForRide'

const PHOTON = 'GET https://photon.komoot.io/api/'
const place: Place = { name: 'Polo Park', detail: 'Winnipeg', label: 'Polo Park, Winnipeg', coordinates: [-97.2, 49.88] }
const mine = [{ id: 'q1', ride_id: 'r1', status: 'accepted' }]

beforeEach(() => {
  failOnConsoleError()
})

async function renderLoaded(routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetchMock = mockFetch({ 'GET /api/requests/mine': jsonResponse(200, []), ...routes })
  const hook = renderHook(() => useMyRequestForRide('r2'))
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return { ...hook, fetchMock }
}

describe('useMyRequestForRide', () => {
  it("finds the user's request on this ride", async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(200, mine) })
    const { result } = renderHook(() => useMyRequestForRide('r1'))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.status).toBe('accepted'))
    expect(result.current.loading).toBe(false)
  })

  it('has no status when the user has not asked yet', async () => {
    const { result } = await renderLoaded()
    expect(result.current.status).toBeNull()
  })

  it('still shows the button when the check fails', async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(500, {}) })
    const { result } = renderHook(() => useMyRequestForRide('r1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.status).toBeNull()
  })

  it('loads again for a new ride', async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(200, mine) })
    const { result, rerender } = renderHook(({ id }) => useMyRequestForRide(id), { initialProps: { id: 'r1' } })
    await waitFor(() => expect(result.current.status).toBe('accepted'))

    rerender({ id: 'r2' })
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.status).toBeNull()
  })

  it('does not update after unmount', async () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/requests/mine': () => answer.promise })
    const { result, unmount } = renderHook(() => useMyRequestForRide('r1'))
    unmount()
    answer.resolve(jsonResponse(200, mine))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current.loading).toBe(true)
  })

  it('asks for a pickup spot when none was typed', async () => {
    const { result, fetchMock } = await renderLoaded()
    await act(() => result.current.request('   '))
    expect(result.current.error).toBe('Enter where you want to be picked up.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('requests a seat at the picked place', async () => {
    const answer = deferred<Response>()
    const { result, fetchMock } = await renderLoaded({ 'POST /api/rides/r2/requests': () => answer.promise })

    let sent!: Promise<void>
    act(() => {
      sent = result.current.request('Polo Park', place)
    })
    expect(result.current.sending).toBe(true)

    answer.resolve(jsonResponse(201, {}))
    await act(() => sent)

    expect(result.current.sending).toBe(false)
    expect(result.current.status).toBe('pending')
    expect(result.current.error).toBe('')
    const body = JSON.parse(fetchMock.mock.calls[1][1]!.body as string)
    expect(body).toEqual({ detour_point: { type: 'Point', coordinates: [-97.2, 49.88] } })
  })

  it('uses the best match for typed text', async () => {
    const { result, fetchMock } = await renderLoaded({
      [PHOTON]: jsonResponse(200, {
        features: [{ geometry: { coordinates: [-96.68, 49.53] }, properties: { state: 'Manitoba', name: 'Main St Steinbach' } }],
      }),
      'POST /api/rides/r2/requests': jsonResponse(201, {}),
    })

    await act(() => result.current.request('  Main St, Steinbach  '))

    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('q')).toBe('Main St, Steinbach')
    expect(JSON.parse(fetchMock.mock.calls[2][1]!.body as string).detour_point.coordinates).toEqual([-96.68, 49.53])
    expect(result.current.status).toBe('pending')
  })

  it('says when the typed place cannot be found', async () => {
    const { result } = await renderLoaded({ [PHOTON]: jsonResponse(200, { features: [] }) })
    await act(() => result.current.request('nowhere at all'))
    expect(result.current.error).toBe('We couldn\'t find that place in Manitoba. Try adding the town, e.g. "Main St, Steinbach".')
    expect(result.current.sending).toBe(false)
    expect(result.current.status).toBeNull()
  })

  it.each([
    [400, 'This ride is full.'],
    [403, "You can't request a seat on your own ride."],
    [404, 'This ride no longer exists.'],
    [409, "You've already requested this ride."],
    [500, 'Something went wrong. Try again.'],
  ])('explains a %i from the server', async (status, message) => {
    const { result } = await renderLoaded({ 'POST /api/rides/r2/requests': jsonResponse(status, { detail: 'nope' }) })
    await act(() => result.current.request('Polo Park', place))
    expect(result.current.error).toBe(message)
    expect(result.current.status).toBeNull()
  })

  it('explains a request that never reached the server', async () => {
    const { result } = await renderLoaded({
      'POST /api/rides/r2/requests': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    await act(() => result.current.request('Polo Park', place))
    expect(result.current.error).toBe('Something went wrong. Try again.')
  })
})
