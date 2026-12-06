import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Ride } from '../components/RideCard'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { usePickups } from './usePickups'

const rides: Ride[] = [
  { id: 'r1', driverId: 'u1', departure: '', seatsLeft: 1 },
  { id: 'r2', driverId: 'u1', departure: '', seatsLeft: 1 },
]

function detours(rideId: string, points: [number, number][]) {
  return jsonResponse(200, {
    ride_id: rideId,
    detours: points.map((coordinates, i) => ({ owner_id: `rider${i}`, detour_point: { type: 'Point', coordinates } })),
  })
}

beforeEach(() => {
  failOnConsoleError()
})

describe('usePickups', () => {
  it('adds pickups to the rides once they load', async () => {
    mockFetch({
      'GET /api/rides/r1/detours': detours('r1', [[-97.1, 49.8]]),
      'GET /api/rides/r2/detours': detours('r2', []),
    })
    const { result } = renderHook(() => usePickups(rides, ['r1', 'r2']))
    expect(result.current).toEqual(rides)

    await waitFor(() => expect(result.current[0].pickups).toEqual([{ riderId: 'rider0', point: [-97.1, 49.8] }]))
    // No pickups means the ride is left as it was.
    expect(result.current[1]).toBe(rides[1])
  })

  it('fetches each ride once, whatever the order or repeats', async () => {
    const fetchMock = mockFetch({
      'GET /api/rides/r1/detours': detours('r1', []),
      'GET /api/rides/r2/detours': detours('r2', []),
    })
    const { rerender } = renderHook(({ ids }) => usePickups(rides, ids), { initialProps: { ids: ['r2', 'r1', 'r2'] } })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    rerender({ ids: ['r1', 'r2'] })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fetches nothing without ride ids', () => {
    const fetchMock = mockFetch({})
    const { result } = renderHook(() => usePickups(rides, []))
    expect(result.current).toEqual(rides)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('leaves the ride alone when its pickups are refused', async () => {
    const fetchMock = mockFetch({ 'GET /api/rides/r1/detours': jsonResponse(403, { detail: 'Not on this ride' }) })
    const { result } = renderHook(() => usePickups(rides, ['r1']))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current).toEqual(rides)
  })

  it('does not update after unmount', async () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/rides/r1/detours': () => answer.promise })
    const { result, unmount } = renderHook(() => usePickups(rides, ['r1']))
    unmount()
    answer.resolve(detours('r1', [[-97.1, 49.8]]))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current).toEqual(rides)
  })
})
