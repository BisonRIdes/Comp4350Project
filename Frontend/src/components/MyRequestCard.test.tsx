import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reverseGeocode } from '../lib/geocode'
import type { Payment } from '../lib/payments'
import type { RideRequestDetails } from '../lib/rideRequests'
import { deferred } from '../test/utils'
import { MyRequestCard } from './MyRequestCard'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))
// Payments are tested elsewhere; this stub only shows that the card passes the payment on.
vi.mock('./SeatPayment', () => ({
  SeatPayment: ({ payment }: { payment: Payment }) => <p>payment {payment.status}</p>,
}))

const request: RideRequestDetails = {
  id: 'q1',
  ride_id: 'r1',
  rider_id: 'u1',
  status: 'pending',
  rider_username: 'sam',
  driver_username: 'bison',
  departure_time: '2026-11-10T08:15',
  origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
}
const accepted: RideRequestDetails = { ...request, status: 'accepted' }
const payment: Payment = { request_id: 'q1', ride_id: 'r1', amount_cents: 500, status: 'unpaid', client_secret: 'cs' }

function renderCard(props: Partial<Parameters<typeof MyRequestCard>[0]> = {}) {
  render(
    <MemoryRouter>
      <MyRequestCard request={request} {...props} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(reverseGeocode).mockResolvedValue(null)
})

describe('MyRequestCard', () => {
  it('shows the driver, the ride and its status', async () => {
    vi.mocked(reverseGeocode).mockResolvedValue('St. Vital')
    renderCard()
    expect(screen.getByText('bison')).toBeInTheDocument()
    expect(screen.getByText(/Tue, Nov 10, 8:15\sa\.m\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View ride' })).toHaveAttribute('href', '/rides/r1')
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(await screen.findByText('St. Vital → University of Manitoba')).toBeInTheDocument()
  })

  it.each([
    ['accepted', 'Accepted'],
    ['declined', 'Declined'],
  ] as const)('shows a %s request', (status, label) => {
    renderCard({ request: { ...request, status } })
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('has no buttons when there is nothing to undo', () => {
    renderCard()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows the payment for an accepted seat', () => {
    renderCard({ request: accepted, payment })
    expect(screen.getByText('payment unpaid')).toBeInTheDocument()
  })

  it('cancels a pending request in one click', async () => {
    const result = deferred<string>()
    const onCancel = vi.fn(() => result.promise)
    renderCard({ onCancel })

    await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Cancelling…' })).toBeDisabled()

    result.resolve('')
    expect(await screen.findByRole('button', { name: 'Cancel request' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows why cancelling failed', async () => {
    renderCard({ onCancel: async () => 'This request is already gone.' })
    await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This request is already gone.')
  })

  it('asks before leaving an accepted ride', async () => {
    const onCancel = vi.fn().mockResolvedValue('')
    renderCard({ request: accepted, onCancel })

    await userEvent.click(screen.getByRole('button', { name: 'Leave ride' }))
    expect(onCancel).not.toHaveBeenCalled()
    expect(screen.getByText("Give up your seat? If you paid, you'll get a full refund.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Leave ride' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Keep seat' }))
    expect(screen.queryByText(/Give up your seat/)).not.toBeInTheDocument()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('leaves an accepted ride after confirming', async () => {
    const result = deferred<string>()
    const onCancel = vi.fn(() => result.promise)
    renderCard({ request: accepted, payment, onCancel })

    await userEvent.click(screen.getByRole('button', { name: 'Leave ride' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, leave' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Leaving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Keep seat' })).toBeDisabled()

    result.resolve("Couldn't cancel right now. Try again.")
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't cancel right now. Try again.")
    expect(screen.queryByText(/Give up your seat/)).not.toBeInTheDocument()
  })
})
