import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { deferred, jsonResponse, mockFetch, renderPage, signIn, testUser } from '../test/utils'
import { stubPlace } from '../test/fixtures'
import PostRidePage from './PostRidePage'

vi.mock('../components/AddressInput', () => import('../test/stubs'))

const POST = 'POST /api/rides'
const driver = { ...testUser, is_driver: true }
const future = '2030-01-01T08:00'

function renderPostRide() {
  renderPage(<PostRidePage />, { path: '/post-ride' })
}

async function fillForm({ pick = true, departure = future, price = '5' } = {}) {
  if (pick) await userEvent.click(screen.getByRole('button', { name: 'Pick Leaving from' }))
  if (departure) fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: departure } })
  if (price) await userEvent.type(screen.getByLabelText('Price per seat'), price)
}

const submit = () => userEvent.click(screen.getByRole('button', { name: /post ride/i }))
const sentBody = (fetchMock: ReturnType<typeof mockFetch>) => JSON.parse(fetchMock.mock.calls[0][1]!.body as string)

describe('PostRidePage', () => {
  it('tells a rider that posting is for drivers', () => {
    signIn()
    renderPostRide()
    expect(screen.getByText('Posting rides is for drivers.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Find a ride' })).toHaveAttribute('href', '/dashboard')
    expect(screen.queryByRole('button', { name: /post ride/i })).not.toBeInTheDocument()
  })

  it('requires every field', async () => {
    signIn(driver)
    const fetchMock = mockFetch({})
    renderPostRide()

    await submit()

    expect(screen.getByText('Enter where you are leaving from.')).toBeInTheDocument()
    expect(screen.getByText('Choose when you are leaving.')).toBeInTheDocument()
    expect(screen.getByText('Enter a price per seat.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('needs an address picked from the list, not just typed', async () => {
    signIn(driver)
    mockFetch({})
    renderPostRide()
    await userEvent.type(screen.getByLabelText('Leaving from'), 'somewhere')
    await fillForm({ pick: false })
    await submit()
    expect(screen.getByText('Pick an address from the list so riders know exactly where to meet you.')).toBeInTheDocument()
  })

  it('clears a field error once the field changes', async () => {
    signIn(driver)
    mockFetch({})
    renderPostRide()
    await submit()
    await fillForm()
    expect(screen.queryByText('Enter where you are leaving from.')).not.toBeInTheDocument()
    expect(screen.queryByText('Choose when you are leaving.')).not.toBeInTheDocument()
    expect(screen.queryByText('Enter a price per seat.')).not.toBeInTheDocument()
  })

  it('refuses a time in the past', async () => {
    signIn(driver)
    mockFetch({})
    renderPostRide()
    await fillForm({ departure: '2020-01-01T08:00' })
    await submit()
    expect(screen.getByText('Pick a time in the future.')).toBeInTheDocument()
  })

  it.each([
    ['0', 'Enter a price per seat.'],
    ['-2', 'Enter a price per seat.'],
    ['0.49', 'Riders pay by card, so a seat has to cost at least $0.50.'],
  ])('refuses a price of %s', async (price, message) => {
    signIn(driver)
    const fetchMock = mockFetch({})
    renderPostRide()
    await fillForm({ price })
    await submit()
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not post the previous price after a third decimal place is entered', async () => {
    signIn(driver)
    const fetchMock = mockFetch({})
    renderPostRide()
    await fillForm({ price: '4.99' })

    fireEvent.change(screen.getByLabelText('Price per seat'), { target: { value: '4.999' } })
    await submit()

    expect(screen.getByText('Please enter a price with up to two decimal places (for example, $5.25).')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows what a full car earns', async () => {
    signIn(driver)
    renderPostRide()
    await userEvent.type(screen.getByLabelText('Price per seat'), '4.5')
    expect(screen.getByText(/With all 3 seats filled you'd get/)).toHaveTextContent('$13.50')

    await userEvent.click(screen.getByRole('button', { name: 'Remove a seat' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove a seat' }))
    expect(screen.getByText(/With all 1 seat filled/)).toHaveTextContent('$4.50')
  })

  it('posts the ride and goes to the dashboard', async () => {
    signIn(driver)
    const answer = deferred<Response>()
    const fetchMock = mockFetch({ [POST]: () => answer.promise })
    renderPostRide()

    await fillForm({ price: '0.5' })
    await userEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
    await submit()

    expect(screen.getByRole('button', { name: /posting/i })).toBeDisabled()
    expect(sentBody(fetchMock)).toEqual({
      origin_point: { type: 'Point', coordinates: stubPlace.coordinates },
      departure_time: new Date(future).toISOString(),
      seats: 4,
      price_cents: 50,
      origin_label: stubPlace.label,
      destination_label: 'University of Manitoba',
    })

    answer.resolve(jsonResponse(201, {}))
    expect(await screen.findByText('Now at /dashboard')).toBeInTheDocument()
  })

  it('sends the price in whole cents', async () => {
    signIn(driver)
    const fetchMock = mockFetch({ [POST]: jsonResponse(201, {}) })
    renderPostRide()
    await fillForm({ price: '4.99' })
    await submit()
    expect(sentBody(fetchMock).price_cents).toBe(499)
  })

  it('says when the account is not a driver on the server', async () => {
    signIn(driver)
    mockFetch({ [POST]: jsonResponse(403, { detail: 'Not a driver' }) })
    renderPostRide()
    await fillForm()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent("Your account isn't set up as a driver, so you can't post rides yet.")
  })

  it("shows the server's message for other errors", async () => {
    signIn(driver)
    mockFetch({ [POST]: jsonResponse(422, { detail: [{ loc: ['body', 'seats'], msg: 'too many' }] }) })
    renderPostRide()
    await fillForm()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('seats: too many')
    expect(screen.getByRole('button', { name: /post ride/i })).toBeEnabled()
  })

  it('says when the server cannot be reached', async () => {
    signIn(driver)
    mockFetch({
      [POST]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderPostRide()
    await fillForm()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server. Check your connection and try again.")
  })

  it('sends someone whose session vanished to log in', async () => {
    const fetchMock = mockFetch({})
    renderPostRide()
    await fillForm()
    await submit()
    expect(screen.getByText('Now at /login')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
