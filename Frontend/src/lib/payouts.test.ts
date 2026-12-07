import { beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, mockFetch } from '../test/utils'
import { fetchPayoutStatus, openStripe } from './payouts'

const assign = vi.fn()

beforeEach(() => {
  assign.mockReset()
  vi.stubGlobal('location', { ...window.location, assign })
})

describe('fetchPayoutStatus', () => {
  it('returns the driver’s payout status', async () => {
    mockFetch({ 'GET /api/payouts/me': jsonResponse(200, { status: 'incomplete' }) })
    expect(await fetchPayoutStatus()).toBe('incomplete')
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/payouts/me': jsonResponse(403, { detail: 'Only drivers get payouts' }) })
    await expect(fetchPayoutStatus()).rejects.toThrow('Only drivers get payouts')
  })
})

describe('openStripe', () => {
  it.each(['onboarding', 'dashboard'] as const)('goes to the Stripe %s link the backend makes', async (page) => {
    const fetchMock = mockFetch({ [`POST /api/payouts/${page}`]: jsonResponse(200, { url: `https://stripe.test/${page}` }) })
    await openStripe(page)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledWith(`https://stripe.test/${page}`)
  })

  it('throws the server message and stays on the page', async () => {
    mockFetch({ 'POST /api/payouts/onboarding': jsonResponse(502, { detail: 'Stripe is down' }) })
    await expect(openStripe('onboarding')).rejects.toThrow('Stripe is down')
    expect(assign).not.toHaveBeenCalled()
  })
})
