import { loadStripe } from '@stripe/stripe-js/pure'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payment } from '../lib/payments'
import type { RideOut } from '../lib/rides'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'

// Stripe.js must never load for real in tests; each test hands loadStripe a fake.
vi.mock('@stripe/stripe-js/pure', () => ({ loadStripe: vi.fn() }))
vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn().mockResolvedValue(null) }))

const POST = 'POST /api/requests/q1/payment'
const GET = 'GET /api/requests/q1/payment'
const RIDES = 'GET /api/rides'

const unpaid: Payment = { request_id: 'q1', ride_id: 'r1', amount_cents: 550, status: 'unpaid', client_secret: 'cs_123' }
const paid: Payment = { ...unpaid, status: 'paid', client_secret: null }
// No Z, so the time is local and the label is the same in any time zone.
const ride: RideOut = {
  id: 'r1',
  driver_id: 'u2',
  driver_username: 'sam',
  departure_time: '2030-01-08T08:15',
  seats: 3,
  seats_left: 2,
  origin_label: 'Pembina & Bishop',
}

// paymentsEnabled is read once when payments.ts loads, so each test loads the page fresh with its key.
// test/utils comes from the same fresh load, so renderPage provides the UpdatesContext the page uses.
async function loadPage(key = 'pk_test_123') {
  vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', key)
  vi.resetModules()
  const [{ default: PaymentPage }, utils] = await Promise.all([import('./PaymentPage'), import('../test/utils')])
  return () => utils.renderPage(<PaymentPage />, { path: '/requests/:requestId/pay', route: '/requests/q1/pay' })
}

// A stand-in for Stripe.js: one card element whose events the test fires.
function fakeStripe() {
  const handlers: Record<string, () => void> = {}
  const element = {
    on: vi.fn((event: string, handler: () => void) => {
      handlers[event] = handler
      return element
    }),
    mount: vi.fn(),
    destroy: vi.fn(),
  }
  const group = { create: vi.fn(() => element) }
  const stripe = { elements: vi.fn(() => group), confirmPayment: vi.fn() }
  vi.mocked(loadStripe).mockResolvedValue(stripe as never)
  return { stripe, group, element, fire: (event: string) => act(() => handlers[event]()) }
}

async function renderPayment(answer: Payment | Response, routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetchMock = mockFetch({
    [POST]: answer instanceof Response ? answer : jsonResponse(201, answer),
    [RIDES]: jsonResponse(200, [ride]),
    ...routes,
  })
  const { unmount } = (await loadPage())()
  return { fetchMock, unmount }
}

const payButton = () => screen.getByRole('button', { name: /^Pay/ })

beforeEach(() => {
  failOnConsoleError()
  vi.mocked(loadStripe).mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('PaymentPage', () => {
  it('says so when payments are not set up, without asking the server', async () => {
    const fetchMock = mockFetch({ [RIDES]: jsonResponse(200, []) })
    ;(await loadPage(''))()

    expect(screen.getByRole('alert')).toHaveTextContent("Payments aren't set up yet.")
    expect(screen.getByRole('link', { name: 'Back to rides' })).toHaveAttribute('href', '/dashboard')
    await act(async () => {})
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/rides'])
  })

  it('shows a placeholder while the payment loads', async () => {
    const answer = deferred<Response>()
    await renderPayment(jsonResponse(201, unpaid), { [POST]: () => answer.promise })
    // Let the ride list arrive; the payment is still on its way.
    await act(async () => {})
    expect(screen.getByRole('heading', { level: 1, name: 'Confirm your seat.' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Back to rides' })).not.toBeInTheDocument()
  })

  it('shows the server’s error when the payment cannot start', async () => {
    await renderPayment(jsonResponse(409, { detail: 'This seat is no longer accepted.' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This seat is no longer accepted.')
    expect(screen.getByRole('link', { name: 'Back to rides' })).toBeInTheDocument()
  })

  it('shows the ride and Stripe’s card form for an unpaid seat', async () => {
    const { stripe, group, element, fire } = fakeStripe()
    await renderPayment(unpaid)

    expect(await screen.findByText('Pembina & Bishop → University of Manitoba')).toBeInTheDocument()
    expect(screen.getByText(/Tue, Jan 8, 8:15\sa\.m\./)).toBeInTheDocument()
    expect(screen.getByText('$5.50 CAD')).toBeInTheDocument()
    expect(payButton()).toHaveTextContent('Pay $5.50')
    expect(payButton()).toBeDisabled()

    await act(async () => {})
    expect(loadStripe).toHaveBeenCalledWith('pk_test_123')
    expect(stripe.elements).toHaveBeenCalledWith(expect.objectContaining({ clientSecret: 'cs_123' }))
    expect(group.create).toHaveBeenCalledWith('payment')
    expect(element.mount).toHaveBeenCalledWith(expect.any(HTMLDivElement))

    fire('ready')
    expect(payButton()).toBeEnabled()
  })

  it('still shows the form for an unpaid seat missing its secret and amount', async () => {
    const { stripe } = fakeStripe()
    await renderPayment({ ...unpaid, client_secret: null, amount_cents: null })
    expect(await screen.findByRole('button', { name: /^Pay/ })).toHaveTextContent('Pay $0.00')
    await act(async () => {})
    expect(stripe.elements).toHaveBeenCalledWith(expect.objectContaining({ clientSecret: '' }))
  })

  it('takes the seat to processing, then paid once Stripe confirms it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      const { stripe, fire } = fakeStripe()
      stripe.confirmPayment.mockResolvedValue({})
      let reads = 0
      await renderPayment(unpaid, {
        // Still processing, then a failed check, then paid.
        [GET]: () => [jsonResponse(200, { ...unpaid, status: 'processing' }), jsonResponse(500, {}), jsonResponse(200, paid)][reads++],
      })
      await screen.findByText('$5.50 CAD')
      await act(async () => {})
      fire('ready')

      await userEvent.click(payButton())
      expect(stripe.confirmPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          redirect: 'if_required',
          confirmParams: { return_url: `${window.location.origin}/requests/q1/pay` },
        }),
      )
      expect(screen.getByRole('status')).toHaveTextContent('Confirming your payment with Stripe…')

      for (let tick = 0; tick < 2; tick++) await act(() => vi.advanceTimersByTimeAsync(2000))
      expect(screen.getByRole('status')).toBeInTheDocument()

      await act(() => vi.advanceTimersByTimeAsync(2000))
      expect(screen.getByRole('heading', { level: 1, name: 'Seat confirmed.' })).toBeInTheDocument()
      expect(screen.getByText(/Paid \$5\.50\. If you cancel your seat, you get it all back\./)).toBeInTheDocument()
      expect(reads).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['Stripe’s message', { message: 'Your card has insufficient funds.' }, 'Your card has insufficient funds.'],
    ['a fallback', {}, "Your payment didn't go through. Try again."],
  ])('shows %s when the card is declined', async (_, error, text) => {
    const { stripe, fire } = fakeStripe()
    const result = deferred<{ error: object }>()
    stripe.confirmPayment.mockReturnValue(result.promise)
    await renderPayment(unpaid)
    await screen.findByText('$5.50 CAD')
    await act(async () => {})
    fire('ready')

    await userEvent.click(payButton())
    expect(screen.getByRole('button', { name: 'Paying…' })).toBeDisabled()

    await act(async () => result.resolve({ error }))
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(payButton()).toBeEnabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  // Each case sets Stripe up to fail and returns what to do once the page has loaded.
  it.each([
    ['loads nothing', () => (vi.mocked(loadStripe).mockResolvedValue(null), () => {})],
    ['fails to load', () => (vi.mocked(loadStripe).mockRejectedValue(new Error('offline')), () => {})],
    [
      'cannot show the form',
      () => {
        const { fire } = fakeStripe()
        return () => fire('loaderror')
      },
    ],
  ])('shows an error when Stripe %s', async (_, setUp) => {
    const afterLoad = setUp()
    await renderPayment(unpaid)
    await screen.findByText('$5.50 CAD')
    await act(async () => {})
    afterLoad()

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load the payment form. Check your connection and refresh the page.",
    )
    expect(payButton()).toBeDisabled()
  })

  it('does nothing when submitted before Stripe has loaded', async () => {
    const stripeLoad = deferred<null>()
    vi.mocked(loadStripe).mockReturnValue(stripeLoad.promise)
    await renderPayment(unpaid)
    await screen.findByText('$5.50 CAD')

    act(() => payButton().closest('form')!.requestSubmit())
    expect(screen.queryByRole('button', { name: 'Paying…' })).not.toBeInTheDocument()
  })

  it('removes the card form when leaving', async () => {
    const { element } = fakeStripe()
    const { unmount } = await renderPayment(unpaid)
    await screen.findByText('$5.50 CAD')
    await act(async () => {})
    expect(element.mount).toHaveBeenCalledTimes(1)

    unmount()
    expect(element.destroy).toHaveBeenCalledTimes(1)
  })

  it('does not mount the form when the page is left before Stripe loads', async () => {
    const { element } = fakeStripe()
    const stripeLoad = deferred<unknown>()
    vi.mocked(loadStripe).mockReturnValue(stripeLoad.promise as never)
    const { unmount } = await renderPayment(unpaid)
    await screen.findByText('$5.50 CAD')

    unmount()
    await act(async () => stripeLoad.resolve({ elements: vi.fn() }))
    expect(element.mount).not.toHaveBeenCalled()
  })

  it('ignores the payment when the page is left before it arrives', async () => {
    const answer = deferred<Response>()
    const { unmount } = await renderPayment(unpaid, { [POST]: () => answer.promise })
    unmount()
    await act(async () => answer.resolve(jsonResponse(201, unpaid)))
    expect(loadStripe).not.toHaveBeenCalled()
  })

  it('ignores an error when the page is left before it arrives', async () => {
    const answer = deferred<Response>()
    const { unmount } = await renderPayment(unpaid, { [POST]: () => answer.promise })
    unmount()
    await act(async () => answer.resolve(jsonResponse(500, {})))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a seat that is already being confirmed', async () => {
    await renderPayment({ ...unpaid, status: 'processing', client_secret: null })
    expect(await screen.findByRole('status')).toHaveTextContent('Confirming your payment with Stripe…')
    expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument()
    expect(loadStripe).not.toHaveBeenCalled()
  })

  it('shows a seat that is already paid', async () => {
    await renderPayment(paid)
    expect(await screen.findByRole('heading', { level: 1, name: 'Seat confirmed.' })).toBeInTheDocument()
    expect(screen.getByText('You’re all set. We emailed a receipt to your student email.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to rides' })).toBeInTheDocument()
  })

  it('shows a ride with no price without an amount', async () => {
    await renderPayment({ ...paid, amount_cents: null })
    expect(await screen.findByText(/Paid \$0\.00\./)).toBeInTheDocument()
    await screen.findByText('Pembina & Bishop → University of Manitoba')
    expect(screen.queryByText('Your seat')).not.toBeInTheDocument()
  })

  it('shows just the amount when the ride is not in the list', async () => {
    await renderPayment(paid, { [RIDES]: jsonResponse(200, []) })
    expect(await screen.findByText('$5.50 CAD')).toBeInTheDocument()
    expect(screen.queryByText(/University of Manitoba/)).not.toBeInTheDocument()
  })
})
