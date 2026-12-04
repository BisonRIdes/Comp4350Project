import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectApiError, jsonResponse, mockFetch } from '../test/utils'
import {
  DESTINATION,
  DESTINATION_POINT,
  deleteRide,
  fetchPickups,
  fetchRide,
  fetchUpcomingRides,
  formatDeparture,
  routeLabel,
  toLocalInputValue,
  toRide,
  updateRide,
  type RideOut,
} from './rides'

const raw: RideOut = {
  id: 7,
  driver_id: 3,
  driver_username: 'bison',
  departure_time: '2026-11-10T08:15:00Z',
  seats: 3,
  seats_left: 2,
  origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
  origin_label: 'Pembina & Bishop',
  price_cents: 550,
}

describe('toRide', () => {
  it('turns the API shape into a ride', () => {
    expect(toRide(raw)).toEqual({
      id: '7',
      driverId: '3',
      driver: 'bison',
      from: 'Pembina & Bishop',
      to: DESTINATION,
      origin: [-97.2, 49.9],
      destination: DESTINATION_POINT,
      departure: '2026-11-10T08:15:00Z',
      price: 5.5,
      seatsLeft: 2,
    })
  })

  it('uses the destination when the backend sends one', () => {
    const ride = toRide({
      ...raw,
      destination_label: 'Polo Park',
      destination_point: { type: 'Point', coordinates: [-97.2, 49.88] },
    })
    expect(ride.to).toBe('Polo Park')
    expect(ride.destination).toEqual([-97.2, 49.88])
  })

  it('leaves out a missing price and start', () => {
    const ride = toRide({ ...raw, price_cents: null, origin_point: undefined, origin_label: undefined })
    expect(ride.price).toBeUndefined()
    expect(ride.origin).toBeUndefined()
    expect(ride.from).toBeUndefined()
  })
})

describe('routeLabel', () => {
  it('shows start and end', () => {
    expect(routeLabel(toRide(raw))).toBe(`Pembina & Bishop → ${DESTINATION}`)
  })

  it('shows only the destination when the start is unknown', () => {
    expect(routeLabel({ id: '1', driverId: '2', departure: '', seatsLeft: 1, to: 'Polo Park' })).toBe('Polo Park')
    expect(routeLabel({ id: '1', driverId: '2', departure: '', seatsLeft: 1 })).toBe(DESTINATION)
  })
})

describe('formatDeparture', () => {
  it('shows weekday, date and time', () => {
    // No Z, so this is local time and the test works in any time zone.
    expect(formatDeparture('2026-11-10T08:15')).toMatch(/^Tue, Nov 10, 8:15\sa\.m\.$/)
  })
})

describe('toLocalInputValue', () => {
  it('gives local date and time for a datetime-local input', () => {
    expect(toLocalInputValue(new Date(2026, 10, 10, 8, 5))).toBe('2026-11-10T08:05')
  })
})

describe('fetchUpcomingRides', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns only rides that have not left yet', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-10T12:00:00Z'), toFake: ['Date'] })
    const later = { ...raw, id: 2, departure_time: '2026-11-10T13:00:00Z' }
    const fetchMock = mockFetch({ 'GET /api/rides': jsonResponse(200, [raw, later]) })

    expect(await fetchUpcomingRides()).toEqual([later])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws with the status when the request fails', async () => {
    mockFetch({ 'GET /api/rides': jsonResponse(500, {}) })
    await expect(fetchUpcomingRides()).rejects.toThrow('Status 500')
  })
})

describe('fetchRide', () => {
  it('returns the response as is', async () => {
    mockFetch({ 'GET /api/rides/7': jsonResponse(404, { detail: 'Ride not found' }) })
    const response = await fetchRide('7')
    expect(response.status).toBe(404)
  })
})

describe('fetchPickups', () => {
  it('returns each rider and where they get picked up', async () => {
    mockFetch({
      'GET /api/rides/7/detours': jsonResponse(200, {
        ride_id: '7',
        detours: [{ owner_id: 'u2', detour_point: { type: 'Point', coordinates: [-97.1, 49.8] } }],
      }),
    })
    expect(await fetchPickups('7')).toEqual([{ riderId: 'u2', point: [-97.1, 49.8] }])
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/rides/7/detours': jsonResponse(403, { detail: 'Not on this ride' }) })
    await expectApiError(fetchPickups('7'), 403, 'Not on this ride')
  })
})

describe('updateRide', () => {
  it('sends only the changes', async () => {
    const fetchMock = mockFetch({ 'PATCH /api/rides/7': jsonResponse(200, raw) })
    const response = await updateRide('7', { seats: 4 })
    expect(response.status).toBe(200)
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ seats: 4 })
  })
})

describe('deleteRide', () => {
  it('sends a DELETE and returns the response', async () => {
    const fetchMock = mockFetch({ 'DELETE /api/rides/7': new Response(null, { status: 204 }) })
    const response = await deleteRide('7')
    expect(response.status).toBe(204)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
