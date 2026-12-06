import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { RideRequestDetails } from '../lib/rideRequests'
import { deferred, jsonResponse, mockFetch, renderPage, signIn } from '../test/utils'
import HistoryPage from './HistoryPage'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn().mockResolvedValue(null) }))

const MINE = 'GET /api/requests/mine'

function request(id: string, driver: string, status: RideRequestDetails['status']): RideRequestDetails {
  return {
    id,
    ride_id: `ride-${id}`,
    rider_id: 'u1',
    status,
    rider_username: 'bison',
    driver_username: driver,
    departure_time: '2030-01-01T08:00:00Z',
    origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
  }
}

function renderHistory() {
  signIn()
  renderPage(<HistoryPage />, { path: '/history' })
}

describe('HistoryPage', () => {
  it('shows a placeholder, then every request, latest ride first', async () => {
    const answer = deferred<Response>()
    mockFetch({ [MINE]: () => answer.promise })
    renderHistory()
    expect(screen.getByLabelText('Loading request history')).toBeInTheDocument()

    answer.resolve(jsonResponse(200, [request('q1', 'sam', 'accepted'), request('q2', 'alex', 'declined')]))

    const items = await screen.findAllByRole('article')
    expect(items.map((item) => item.querySelector('p')!.textContent)).toEqual([
      'alex declined your request',
      'sam accepted your request',
    ])
  })

  it('suggests finding a ride when there are none', async () => {
    mockFetch({ [MINE]: jsonResponse(200, []) })
    renderHistory()
    expect(await screen.findByRole('status')).toHaveTextContent("You haven't requested any rides yet.")
    expect(screen.getByRole('link', { name: 'Find a ride' })).toHaveAttribute('href', '/dashboard')
  })

  it('shows an error when the requests cannot load', async () => {
    mockFetch({ [MINE]: jsonResponse(500, {}) })
    renderHistory()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your requests.")
  })
})
