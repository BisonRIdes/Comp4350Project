import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Payment } from '../lib/payments'
import { SeatPayment } from './SeatPayment'

const payment: Payment = { request_id: 'q1', ride_id: 'r1', amount_cents: 550, status: 'unpaid', client_secret: 'cs' }

function renderPayment(changes: Partial<Payment>) {
  render(
    <MemoryRouter>
      <SeatPayment payment={{ ...payment, ...changes }} />
    </MemoryRouter>,
  )
}

describe('SeatPayment', () => {
  it('links a paid seat to its receipt page', () => {
    renderPayment({ status: 'paid', client_secret: null })
    expect(screen.getByRole('link', { name: 'Paid $5.50' })).toHaveAttribute('href', '/requests/q1/pay')
  })

  it('shows $0.00 for a paid seat with no amount', () => {
    renderPayment({ status: 'paid', amount_cents: null })
    expect(screen.getByRole('link', { name: 'Paid $0.00' })).toBeInTheDocument()
  })

  it.each(['unpaid', 'processing'] as const)('asks to pay a %s seat with a price', (status) => {
    renderPayment({ status })
    expect(screen.getByRole('link', { name: 'Pay $5.50' })).toHaveAttribute('href', '/requests/q1/pay')
  })

  it('needs no payment on a free ride', () => {
    renderPayment({ amount_cents: null })
    expect(screen.getByText('No payment needed')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
