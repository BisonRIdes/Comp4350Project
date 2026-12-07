import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdatesContext } from '../hooks/useUpdates'
import { reverseGeocode } from '../lib/geocode'
import type { RideRequestDetails } from '../lib/rideRequests'
import { deferred, jsonResponse, mockFetch, stubUpdates } from '../test/utils'
import { IncomingRequestCard } from './IncomingRequestCard'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))

const request: RideRequestDetails = {
  id: 'q1',
  ride_id: 'r1',
  rider_id: 'u3',
  status: 'pending',
  rider_username: 'sam',
  driver_username: 'bison',
  departure_time: '2026-11-10T08:15',
  origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
}

function PreviewStub() {
  const location = useLocation()
  return (
    <p>
      preview {location.pathname}
      {location.search} for {(location.state as { request: RideRequestDetails }).request.id}
    </p>
  )
}

// The card loads the rider's rating as a rider, to help the driver decide.
const RIDER_RATING = 'GET /api/users/u3/rating'
const riderRating = jsonResponse(200, {
  user_id: 'u3',
  as_driver: { average: null, count: 0 },
  as_rider: { average: 4.8, count: 5 },
  recent_comments: [],
})

// Answers the rider's rating plus whatever the test adds.
function routes(extra: Parameters<typeof mockFetch>[0] = {}) {
  return mockFetch({ [RIDER_RATING]: riderRating, ...extra })
}

let updates = stubUpdates()

function renderCard() {
  render(
    <UpdatesContext value={updates}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<IncomingRequestCard request={request} />} />
          <Route path="/rides/:rideId" element={<PreviewStub />} />
        </Routes>
      </MemoryRouter>
    </UpdatesContext>,
  )
}

beforeEach(() => {
  updates = stubUpdates()
  vi.mocked(reverseGeocode).mockResolvedValue(null)
})

describe('IncomingRequestCard', () => {
  it('shows who wants to join and when', () => {
    routes()
    renderCard()
    expect(screen.getByText('S')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'sam' })).toBeInTheDocument()
    expect(screen.getByText('wants to join your ride')).toBeInTheDocument()
    expect(screen.getByText('University of Manitoba')).toBeInTheDocument()
    expect(screen.getByText(/Tue, Nov 10, 8:15\sa\.m\./)).toBeInTheDocument()
  })

  it("shows the rider's rating as a rider", async () => {
    routes()
    renderCard()
    expect(await screen.findByText('4.8')).toBeInTheDocument()
    expect(screen.getByText('(5)')).toBeInTheDocument()
  })

  it('shows where the ride starts once the name is known', async () => {
    routes()
    vi.mocked(reverseGeocode).mockResolvedValue('St. Vital')
    renderCard()
    expect(await screen.findByText('St. Vital → University of Manitoba')).toBeInTheDocument()
  })

  it('previews the ride with the request attached', async () => {
    routes()
    renderCard()
    await userEvent.click(screen.getByRole('link', { name: 'Preview ride' }))
    expect(screen.getByText('preview /rides/r1?request=q1 for q1')).toBeInTheDocument()
  })

  it('accepts the request, disabling both buttons meanwhile', async () => {
    const answer = deferred<Response>()
    const fetchMock = routes({ 'PATCH /api/requests/q1/accept': () => answer.promise })
    renderCard()

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))

    expect(screen.getByRole('button', { name: 'Accepting…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled()
    // Sent once; the card's other request is the rider's rating.
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/requests/q1/accept')).toHaveLength(1)

    answer.resolve(jsonResponse(200, {}))
    expect(await screen.findByRole('button', { name: 'Accept' })).toBeEnabled()
    expect(updates.refresh).toHaveBeenCalled()
  })

  it('declines the request', async () => {
    const answer = deferred<Response>()
    routes({ 'PATCH /api/requests/q1/decline': () => answer.promise })
    renderCard()

    await userEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(screen.getByRole('button', { name: 'Declining…' })).toBeDisabled()

    answer.resolve(jsonResponse(200, {}))
    expect(await screen.findByRole('button', { name: 'Decline' })).toBeEnabled()
  })

  it('shows why answering failed', async () => {
    routes({ 'PATCH /api/requests/q1/accept': jsonResponse(400, { detail: 'Ride is full' }) })
    renderCard()
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This ride is full.')
  })
})
