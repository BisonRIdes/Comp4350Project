import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { RequestStatus } from '../constants'
import type { Payment } from '../lib/payments'
import { deferred } from '../test/utils'
import { SeatActions } from './SeatActions'

const payment: Payment = { request_id: 'q1', ride_id: 'r1', amount_cents: 550, status: 'unpaid', client_secret: 'cs' }

function renderSeat(props: Partial<Parameters<typeof SeatActions>[0]> = {}) {
  const onCancel = props.onCancel ?? vi.fn<() => Promise<string>>().mockResolvedValue('')
  render(
    <MemoryRouter>
      <SeatActions status={RequestStatus.Pending} {...props} onCancel={onCancel} />
    </MemoryRouter>,
  )
  return onCancel
}

describe('SeatActions', () => {
  it('cancels a pending request in one click, showing that it is busy', async () => {
    const result = deferred<string>()
    const onCancel = renderSeat({ onCancel: vi.fn(() => result.promise) })
    expect(screen.getByText('Pending')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Cancelling…' })).toBeDisabled()

    result.resolve('')
    expect(await screen.findByRole('button', { name: 'Cancel request' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks before giving up an accepted seat', async () => {
    const result = deferred<string>()
    const onCancel = renderSeat({ status: RequestStatus.Accepted, onCancel: vi.fn(() => result.promise) })

    await userEvent.click(screen.getByRole('button', { name: 'Leave ride' }))
    expect(onCancel).not.toHaveBeenCalled()
    expect(screen.getByText("Give up your seat? If you paid, you'll get a full refund.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Leave ride' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Yes, leave' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Leaving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Keep seat' })).toBeDisabled()

    result.resolve('')
    expect(await screen.findByRole('button', { name: 'Leave ride' })).toBeInTheDocument()
    expect(screen.queryByText(/Give up your seat/)).not.toBeInTheDocument()
  })

  it('keeps the seat when the rider backs out', async () => {
    const onCancel = renderSeat({ status: RequestStatus.Accepted })
    await userEvent.click(screen.getByRole('button', { name: 'Leave ride' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep seat' }))
    expect(onCancel).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Leave ride' })).toBeInTheDocument()
  })

  it('shows why cancelling failed, and clears it on the next try', async () => {
    const onCancel = vi.fn<() => Promise<string>>().mockResolvedValueOnce("Couldn't cancel. Try again.").mockResolvedValue('')
    renderSeat({ onCancel })

    await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't cancel. Try again.")

    await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the payment only when there is one', () => {
    renderSeat({ status: RequestStatus.Accepted, payment })
    expect(screen.getByRole('link', { name: 'Pay $5.50' })).toHaveAttribute('href', '/requests/q1/pay')
  })

  it('has no payment link without a payment', () => {
    renderSeat({ status: RequestStatus.Accepted })
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
