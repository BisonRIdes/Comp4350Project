import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reverseGeocode } from '../lib/geocode'
import type { RideRequestDetails } from '../lib/rideRequests'
import { RequestUpdateCard } from './RequestUpdateCard'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))

const request: RideRequestDetails = {
  id: 'q1',
  ride_id: 'r1',
  rider_id: 'u1',
  status: 'accepted',
  rider_username: 'sam',
  driver_username: 'bison',
  departure_time: '2026-11-10T08:15',
  origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
}

function RideStub() {
  const location = useLocation()
  return (
    <p>
      ride {location.pathname}
      {location.search} from {(location.state as { from: string }).from}
    </p>
  )
}

function renderCard(props: Partial<Parameters<typeof RequestUpdateCard>[0]> = {}) {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<RequestUpdateCard request={request} {...props} />} />
        <Route path="/rides/:rideId" element={<RideStub />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(reverseGeocode).mockResolvedValue(null)
})

describe('RequestUpdateCard', () => {
  it.each([
    ['accepted', 'accepted your request', 'Accepted'],
    ['declined', 'declined your request', 'Declined'],
    ['pending', "hasn't answered your request", 'Pending'],
  ] as const)('shows a %s answer', (status, outcome, badge) => {
    renderCard({ request: { ...request, status } })
    expect(screen.getByText('bison')).toBeInTheDocument()
    expect(screen.getByText(outcome)).toBeInTheDocument()
    expect(screen.getByText(badge)).toBeInTheDocument()
  })

  it('shows the ride and when it leaves', async () => {
    vi.mocked(reverseGeocode).mockResolvedValue('St. Vital')
    renderCard()
    expect(screen.getByText(/Tue, Nov 10, 8:15\sa\.m\./)).toBeInTheDocument()
    expect(await screen.findByText('St. Vital → University of Manitoba')).toBeInTheDocument()
  })

  it('labels an unread answer as new', () => {
    renderCard({ isNew: true })
    expect(screen.getByText('New')).toBeInTheDocument()
  })

  it('has no label once read', () => {
    renderCard()
    expect(screen.queryByText('New')).not.toBeInTheDocument()
  })

  it('opens the ride, remembering it came from notifications', async () => {
    renderCard()
    await userEvent.click(screen.getByRole('link', { name: 'View ride' }))
    expect(screen.getByText('ride /rides/r1?from=notifications from notifications')).toBeInTheDocument()
  })
})
