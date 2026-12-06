import { describe, expect, it } from 'vitest'
import { expectApiError, jsonResponse, mockFetch } from '../test/utils'
import {
  acceptRequest,
  cancelRequest,
  declineRequest,
  fetchMyRequests,
  fetchUpdates,
  requestRide,
  type GeoJSONPoint,
} from './rideRequests'

const point: GeoJSONPoint = { type: 'Point', coordinates: [-97.1, 49.8] }
const request = { id: 'q1', ride_id: 'r1', rider_id: 'u2', status: 'pending', detour_point: point }

describe('requestRide', () => {
  it('asks for a seat with the pickup point', async () => {
    const fetchMock = mockFetch({ 'POST /api/rides/r1/requests': jsonResponse(201, request) })
    expect(await requestRide('r1', point)).toEqual(request)
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ detour_point: point })
  })

  it('throws the server message', async () => {
    mockFetch({ 'POST /api/rides/r1/requests': jsonResponse(409, { detail: 'You already asked for this ride' }) })
    await expectApiError(requestRide('r1', point), 409, 'You already asked for this ride')
  })
})

describe.each([
  ['acceptRequest', acceptRequest, 'PATCH /api/requests/q1/accept'],
  ['declineRequest', declineRequest, 'PATCH /api/requests/q1/decline'],
  ['cancelRequest', cancelRequest, 'DELETE /api/requests/q1/cancel'],
])('%s', (_name, action, route) => {
  it('sends the request', async () => {
    const fetchMock = mockFetch({ [route]: jsonResponse(200, request) })
    await expect(action('q1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws the server message', async () => {
    mockFetch({ [route]: jsonResponse(404, { detail: 'Request not found' }) })
    await expectApiError(action('q1'), 404, 'Request not found')
  })
})

describe('fetchUpdates', () => {
  it('returns pending requests and answers', async () => {
    const updates = { pending_requests: [request], request_updates: [] }
    mockFetch({ 'GET /api/updates': jsonResponse(200, updates) })
    expect(await fetchUpdates()).toEqual(updates)
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/updates': jsonResponse(500, { detail: 'Database down' }) })
    await expectApiError(fetchUpdates(), 500, 'Database down')
  })
})

describe('fetchMyRequests', () => {
  it("returns the user's requests", async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(200, [request]) })
    expect(await fetchMyRequests()).toEqual([request])
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/requests/mine': jsonResponse(403, { detail: 'Not allowed' }) })
    await expectApiError(fetchMyRequests(), 403, 'Not allowed')
  })
})
