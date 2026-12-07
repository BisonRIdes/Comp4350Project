import { loadStripe } from '@stripe/stripe-js/pure'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, mockFetch } from '../test/utils'
import { formatPrice, readPayment, startPayment, type Payment } from './payments'

// Stripe.js must never load for real in tests.
vi.mock('@stripe/stripe-js/pure', () => ({ loadStripe: vi.fn() }))

const payment: Payment = { request_id: 'q1', ride_id: 'r1', amount_cents: 550, status: 'unpaid', client_secret: 'cs' }

// The key is read once when the module loads, so each case imports a fresh copy.
async function loadWithKey(key: string | undefined) {
  vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', key)
  vi.resetModules()
  return import('./payments')
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('formatPrice', () => {
  it.each([
    [550, '$5.50'],
    [0, '$0.00'],
    [1234, '$12.34'],
  ])('shows %i cents as %s', (cents, text) => {
    expect(formatPrice(cents)).toBe(text)
  })
})

describe('paymentsEnabled', () => {
  it('is on with a publishable key', async () => {
    expect((await loadWithKey('pk_test_123')).paymentsEnabled).toBe(true)
  })

  it.each([
    ['empty', ''],
    ['not set', undefined],
  ])('is off when the key is %s', async (_, key) => {
    expect((await loadWithKey(key)).paymentsEnabled).toBe(false)
  })
})

describe('getStripe', () => {
  it('loads Stripe once with the publishable key and reuses it', async () => {
    const fakeStripe = { elements: vi.fn() }
    vi.mocked(loadStripe).mockResolvedValue(fakeStripe as never)
    const { getStripe } = await loadWithKey('pk_test_123')

    expect(await getStripe()).toBe(fakeStripe)
    expect(await getStripe()).toBe(fakeStripe)
    expect(loadStripe).toHaveBeenCalledTimes(1)
    expect(loadStripe).toHaveBeenCalledWith('pk_test_123')
  })
})

describe('startPayment', () => {
  it('posts and returns the payment', async () => {
    const fetchMock = mockFetch({ 'POST /api/requests/q1/payment': jsonResponse(201, payment) })
    expect(await startPayment('q1')).toEqual(payment)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws the server message', async () => {
    mockFetch({ 'POST /api/requests/q1/payment': jsonResponse(409, { detail: 'Seat is not accepted' }) })
    await expect(startPayment('q1')).rejects.toThrow('Seat is not accepted')
  })
})

describe('readPayment', () => {
  it('returns the payment', async () => {
    mockFetch({ 'GET /api/requests/q1/payment': jsonResponse(200, { ...payment, status: 'paid' }) })
    expect(await readPayment('q1')).toEqual({ ...payment, status: 'paid' })
  })

  it('throws a fallback message when the server says nothing', async () => {
    mockFetch({ 'GET /api/requests/q1/payment': new Response(null, { status: 500 }) })
    await expect(readPayment('q1')).rejects.toThrow('Something went wrong (500). Please try again.')
  })
})
