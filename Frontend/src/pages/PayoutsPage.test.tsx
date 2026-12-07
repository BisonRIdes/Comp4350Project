import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deferred, failOnConsoleError, jsonResponse, mockFetch, renderPage, signIn, testUser } from '../test/utils'
import PayoutsPage from './PayoutsPage'

const STATUS = 'GET /api/payouts/me'
const assign = vi.fn()

function renderPayouts(routes: Parameters<typeof mockFetch>[0]) {
  const fetchMock = mockFetch(routes)
  renderPage(<PayoutsPage />, { path: '/payouts' })
  return fetchMock
}

beforeEach(() => {
  failOnConsoleError()
  signIn({ ...testUser, is_driver: true })
  assign.mockReset()
  vi.stubGlobal('location', { ...window.location, assign })
})

describe('PayoutsPage', () => {
  it('shows a placeholder while the status loads', () => {
    const answer = deferred<Response>()
    renderPayouts({ [STATUS]: () => answer.promise })
    expect(screen.getByRole('heading', { level: 1, name: 'Get paid.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Loading payouts')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
  })

  it.each([
    ['not_started', 'Set up payouts', 'Set up payouts with Stripe', 'onboarding'],
    ['incomplete', 'Stripe still needs a few details', 'Continue with Stripe', 'onboarding'],
    ['active', 'Payouts are on', 'Open my Stripe dashboard', 'dashboard'],
  ])('when %s, shows "%s" and opens the Stripe %s', async (status, title, button, page) => {
    const fetchMock = renderPayouts({
      [STATUS]: jsonResponse(200, { status }),
      [`POST /api/payouts/${page}`]: jsonResponse(200, { url: `https://stripe.test/${page}` }),
    })
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading payouts')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: button }))

    expect(fetchMock).toHaveBeenCalledWith(`/api/payouts/${page}`, expect.objectContaining({ method: 'POST' }))
    expect(assign).toHaveBeenCalledWith(`https://stripe.test/${page}`)
    // Stays busy while the browser leaves for Stripe.
    expect(screen.getByRole('button', { name: 'Opening Stripe…' })).toBeDisabled()
  })

  it('shows an error when the status cannot be loaded', async () => {
    renderPayouts({ [STATUS]: jsonResponse(403, { detail: 'Only drivers can set up payouts' }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Only drivers can set up payouts')
    expect(screen.queryByLabelText('Loading payouts')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stripe/ })).not.toBeInTheDocument()
  })

  it('shows the server’s error when Stripe cannot be opened, and lets the driver try again', async () => {
    const answer = deferred<Response>()
    renderPayouts({ [STATUS]: jsonResponse(200, { status: 'not_started' }), 'POST /api/payouts/onboarding': () => answer.promise })

    await userEvent.click(await screen.findByRole('button', { name: 'Set up payouts with Stripe' }))
    expect(screen.getByRole('button', { name: 'Opening Stripe…' })).toBeDisabled()

    answer.resolve(jsonResponse(502, { detail: 'Stripe is down' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Stripe is down')
    expect(screen.getByRole('button', { name: 'Set up payouts with Stripe' })).toBeEnabled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('shows a fallback when the error has no message', async () => {
    renderPayouts({
      [STATUS]: jsonResponse(200, { status: 'active' }),
      'POST /api/payouts/dashboard': () => {
        throw new Error('')
      },
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Open my Stripe dashboard' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach Stripe. Try again in a minute.")
  })
})
