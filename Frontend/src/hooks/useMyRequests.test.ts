import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { RideRequestDetails } from '../lib/rideRequests'
import { deferred, failOnConsoleError, jsonResponse, mockFetch, stubUpdates, updatesWrapper } from '../test/utils'
import { useMyRequests } from './useMyRequests'

function request(id: string, status: RideRequestDetails['status'], departure_time: string): RideRequestDetails {
  return {
    id,
    ride_id: `ride-${id}`,
    rider_id: 'u1',
    status,
    rider_username: 'bison',
    driver_username: 'driver',
    departure_time,
    origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
  }
}

const waiting = request('q1', 'pending', '2030-01-01T08:00:00Z')
const accepted = request('q2', 'accepted', '2030-01-02T08:00:00Z')
const declined = request('q3', 'declined', '2030-01-03T08:00:00Z')
const departed = request('q4', 'accepted', '2020-01-01T08:00:00Z')
const mine = [departed, waiting, accepted, declined]

let updates = stubUpdates()

function renderMyRequests() {
  return renderHook(() => useMyRequests(), { wrapper: updatesWrapper(() => updates) })
}

beforeEach(() => {
  failOnConsoleError()
  updates = stubUpdates()
})

describe('useMyRequests', () => {
  it('splits requests into active ones and history', async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(200, mine) })
    const { result } = renderMyRequests()
    expect(result.current.loading).toBe(true)

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.active).toEqual([waiting, accepted])
    expect(result.current.history).toEqual([declined, accepted, waiting, departed])
    expect(result.current.error).toBe('')
  })

  it('shows an error when loading fails', async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(500, {}) })
    const { result } = renderMyRequests()
    await waitFor(() =>
      expect(result.current.error).toBe("Couldn't load your requests. Check that the server is running and try again."),
    )
    expect(result.current.loading).toBe(false)
    expect(result.current.active).toEqual([])
  })

  it('reloads when a driver answers a request', async () => {
    const fetchMock = mockFetch({ 'GET /api/requests/mine': jsonResponse(200, mine) })
    const { result, rerender } = renderMyRequests()
    await waitFor(() => expect(result.current.loading).toBe(false))

    updates = stubUpdates({ requestUpdates: [{ ...waiting, status: 'accepted' }] })
    rerender()

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })

  it('cancels a request and refreshes both lists', async () => {
    const fetchMock = mockFetch({
      'GET /api/requests/mine': jsonResponse(200, mine),
      'DELETE /api/requests/q1/cancel': new Response(null, { status: 204 }),
    })
    const { result } = renderMyRequests()
    await waitFor(() => expect(result.current.loading).toBe(false))

    let message: string | undefined
    await act(async () => {
      message = await result.current.cancel('q1')
    })

    expect(message).toBe('')
    expect(updates.refresh).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/q1/cancel', expect.objectContaining({ method: 'DELETE' }))
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/requests/mine')).toHaveLength(2)
  })

  it.each([
    [403, 'You can only cancel your own requests.'],
    [404, 'This request is already gone.'],
    [502, "Couldn't cancel right now. Try again."],
  ])('explains a failed cancel with status %i', async (status, expected) => {
    mockFetch({
      'GET /api/requests/mine': jsonResponse(200, mine),
      'DELETE /api/requests/q1/cancel': jsonResponse(status, { detail: 'nope' }),
    })
    const { result } = renderMyRequests()
    await waitFor(() => expect(result.current.loading).toBe(false))

    let message: string | undefined
    await act(async () => {
      message = await result.current.cancel('q1')
    })

    expect(message).toBe(expected)
    expect(updates.refresh).toHaveBeenCalledTimes(1)
  })

  it('explains a cancel that never reached the server', async () => {
    mockFetch({
      'GET /api/requests/mine': jsonResponse(200, mine),
      'DELETE /api/requests/q1/cancel': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const { result } = renderMyRequests()
    await waitFor(() => expect(result.current.loading).toBe(false))

    let message: string | undefined
    await act(async () => {
      message = await result.current.cancel('q1')
    })
    expect(message).toBe("Couldn't cancel right now. Try again.")
  })

  it('does not update after unmount', async () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/requests/mine': () => answer.promise })
    const { result, unmount } = renderMyRequests()
    unmount()

    answer.resolve(jsonResponse(200, mine))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current.loading).toBe(true)
  })
})
