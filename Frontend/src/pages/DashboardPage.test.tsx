import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSeatPayments } from '../hooks/useSeatPayments'
import type { Payment } from '../lib/payments'
import type { RideRequestDetails } from '../lib/rideRequests'
import type { RideOut } from '../lib/rides'
import { stubPlace } from '../test/fixtures'
import { jsonResponse, mockFetch, renderPage, signIn, testUser } from '../test/utils'
import DashboardPage from './DashboardPage'

vi.mock('../components/AddressInput', () => import('../test/stubs'))
vi.mock('../components/LazyRideMap', () => import('../test/stubs'))
vi.mock('../components/SeatActions', () => import('../test/stubs'))
vi.mock('../hooks/useSeatPayments', () => ({ useSeatPayments: vi.fn() }))
vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn().mockResolvedValue(null) }))

const driver = { ...testUser, is_driver: true }

function rideOut(id: string, driverId: string, label: string, departure: string, coordinates: [number, number]): RideOut {
  return {
    id,
    driver_id: driverId,
    driver_username: driverId === testUser.id ? testUser.username : 'sam',
    // Local time (no Z), so the date filter works the same in any time zone.
    departure_time: departure,
    seats: 3,
    seats_left: 2,
    origin_label: label,
    origin_point: { type: 'Point', coordinates },
  }
}

// About 1.3 km, 16 km and 2.2 km from stubPlace ([-97.15, 49.82]).
const ownRide = rideOut('r1', testUser.id, 'Fort Richmond', '2030-01-01T09:00:00', [-97.14, 49.81])
const otherRide = rideOut('r2', 'u2', 'Transcona', '2030-01-01T07:30:00', [-96.95, 49.9])
const seatRide = rideOut('r3', 'u2', 'St. Norbert', '2030-01-02T08:00:00', [-97.15, 49.8])
const rides = [ownRide, otherRide, seatRide]

const seat = {
  id: 'q3',
  ride_id: 'r3',
  rider_id: testUser.id,
  status: 'accepted',
  rider_username: testUser.username,
  driver_username: 'sam',
  departure_time: '2030-01-02T08:00:00',
  origin_point: seatRide.origin_point,
} as RideRequestDetails
const unpaid: Payment = { request_id: 'q3', ride_id: 'r3', amount_cents: 500, status: 'unpaid', client_secret: 'cs' }

const noDetours = (rideId: string) => jsonResponse(200, { ride_id: rideId, detours: [] })

function routes(overrides: Parameters<typeof mockFetch>[0] = {}) {
  return mockFetch({
    'GET /api/rides': jsonResponse(200, rides),
    'GET /api/requests/mine': jsonResponse(200, []),
    'GET /api/rides/r1/detours': noDetours('r1'),
    'GET /api/rides/r3/detours': noDetours('r3'),
    ...overrides,
  })
}

function renderDashboard(route = '/dashboard') {
  renderPage(<DashboardPage />, { path: '/dashboard', route })
}

const listed = async () => {
  await screen.findByRole('heading', { level: 2 })
  await waitFor(() => expect(screen.queryByLabelText('Loading rides')).not.toBeInTheDocument())
  return screen.queryAllByRole('listitem').map((item) => within(item).getByText(/→ University of Manitoba/).textContent)
}
const search = () => userEvent.click(screen.getByRole('button', { name: 'Search' }))

beforeEach(() => {
  vi.mocked(useSeatPayments).mockReturnValue([])
})

describe('DashboardPage', () => {
  it('shows a placeholder, then every upcoming ride in the list and on the map', async () => {
    signIn()
    routes()
    renderDashboard()
    expect(screen.getByLabelText('Loading rides')).toBeInTheDocument()

    expect(await listed()).toEqual([
      'Fort Richmond → University of Manitoba',
      'Transcona → University of Manitoba',
      'St. Norbert → University of Manitoba',
    ])
    expect(screen.getByRole('heading', { level: 2, name: 'Available rides' })).toBeInTheDocument()
    const map = screen.getByLabelText('Map')
    expect(within(map).getAllByRole('button').map((dot) => dot.textContent)).toEqual(['Map dot r1', 'Map dot r2', 'Map dot r3'])
  })

  it("marks the driver's own ride and opens its edit page", async () => {
    signIn(driver)
    routes()
    renderDashboard()
    await listed()
    expect(screen.getByText('Your ride · tap to edit')).toBeInTheDocument()

    await userEvent.click(screen.getByText('Fort Richmond → University of Manitoba'))
    expect(screen.getByText('Now at /rides/r1/edit')).toBeInTheDocument()
  })

  it("opens someone else's ride to request a seat, from the list or the map", async () => {
    signIn()
    routes()
    renderDashboard()
    await listed()
    await userEvent.click(screen.getByText('Transcona → University of Manitoba'))
    expect(screen.getByText('Now at /rides/r2')).toBeInTheDocument()
  })

  it('opens a ride from its map dot', async () => {
    signIn()
    routes()
    renderDashboard()
    await listed()
    await userEvent.click(screen.getByRole('button', { name: 'Map dot r3' }))
    expect(screen.getByText('Now at /rides/r3')).toBeInTheDocument()
  })

  it('highlights the map dot of the hovered card and the other way round', async () => {
    signIn()
    routes()
    renderDashboard()
    await listed()

    await userEvent.hover(screen.getByText('Transcona → University of Manitoba'))
    expect(screen.getByRole('button', { name: 'Map dot r2 (highlighted)' })).toBeInTheDocument()
    await userEvent.unhover(screen.getByText('Transcona → University of Manitoba'))
    expect(screen.getByRole('button', { name: 'Map dot r2' })).toBeInTheDocument()

    await userEvent.hover(screen.getByRole('button', { name: 'Map dot r3' }))
    expect(screen.getByRole('button', { name: 'Map dot r3 (highlighted)' })).toBeInTheDocument()
  })

  it("shows riders' pickups on the map for the driver's own ride", async () => {
    signIn(driver)
    routes({
      'GET /api/rides/r1/detours': jsonResponse(200, {
        ride_id: 'r1',
        detours: [{ owner_id: 'u5', detour_point: { type: 'Point', coordinates: [-97.1, 49.8] } }],
      }),
    })
    renderDashboard()
    expect(await screen.findByRole('button', { name: 'Map dot r1 with 1 pickups' })).toBeInTheDocument()
  })

  describe('filter by', () => {
    it('offers "My rides" only to drivers', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      const options = within(screen.getByRole('combobox', { name: 'Filter by:' })).getAllByRole('option')
      expect(options.map((option) => option.textContent)).toEqual(['All available rides', 'My seats'])
    })

    it("shows the driver's own rides", async () => {
      signIn(driver)
      routes()
      renderDashboard()
      await listed()

      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by:' }), 'rides')

      expect(screen.getByRole('heading', { level: 2, name: 'My rides' })).toBeInTheDocument()
      expect(await listed()).toEqual(['Fort Richmond → University of Manitoba'])
    })

    it('falls back to every ride when a rider asks for "My rides"', async () => {
      signIn()
      routes()
      renderDashboard('/dashboard?view=rides')
      expect(await listed()).toHaveLength(3)
      expect(screen.getByRole('heading', { level: 2, name: 'Available rides' })).toBeInTheDocument()
    })

    it('goes back to every ride', async () => {
      signIn(driver)
      routes()
      renderDashboard('/dashboard?view=rides')
      await listed()
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by:' }), 'all')
      expect(await listed()).toHaveLength(3)
    })

    it.each([
      ['all', 'Sorry, there are no rides available.'],
      ['seats', "You don't have any upcoming seats."],
      ['rides', "You haven't posted any upcoming rides."],
    ])('says when "%s" is empty', async (view, message) => {
      signIn(driver)
      routes({ 'GET /api/rides': jsonResponse(200, []) })
      renderDashboard(`/dashboard?view=${view}`)
      expect(await screen.findByRole('status')).toHaveTextContent(message)
      expect(screen.queryByText('Show all rides')).not.toBeInTheDocument()
    })
  })

  describe('seats', () => {
    it('sums up upcoming seats and unpaid ones, and links to them', async () => {
      signIn()
      vi.mocked(useSeatPayments).mockReturnValue([unpaid])
      routes({ 'GET /api/requests/mine': jsonResponse(200, [seat]) })
      renderDashboard()

      expect(await screen.findByText('You have 1 upcoming seat')).toHaveTextContent('You have 1 upcoming seat · 1 waiting for payment')
      expect(useSeatPayments).toHaveBeenLastCalledWith(['q3'])

      await userEvent.click(screen.getByRole('button', { name: 'View my seats' }))
      expect(screen.getByRole('heading', { level: 2, name: 'My seats' })).toBeInTheDocument()
      expect(await listed()).toEqual(['St. Norbert → University of Manitoba'])
      expect(screen.getByText('Seat accepted, payment unpaid')).toBeInTheDocument()
    })

    it('does not count paid or free seats as waiting for payment', async () => {
      signIn()
      const pending = { ...seat, id: 'q2', ride_id: 'r2', status: 'pending' } as RideRequestDetails
      vi.mocked(useSeatPayments).mockReturnValue([{ ...unpaid, status: 'paid' }])
      routes({ 'GET /api/requests/mine': jsonResponse(200, [seat, pending]) })
      renderDashboard()
      expect(await screen.findByText('You have 2 upcoming seats')).toHaveTextContent(/^You have 2 upcoming seats$/)
    })

    it('cancels a seat and reloads the rides', async () => {
      signIn()
      const fetchMock = routes({
        'GET /api/requests/mine': jsonResponse(200, [seat]),
        'DELETE /api/requests/q3/cancel': jsonResponse(404, { detail: 'gone' }),
      })
      renderDashboard('/dashboard?view=seats')
      await listed()
      const rideLoads = () => fetchMock.mock.calls.filter(([url]) => url === '/api/rides').length
      expect(rideLoads()).toBe(1)

      await userEvent.click(screen.getByRole('button', { name: 'Cancel seat' }))

      expect(await screen.findByText('This request is already gone.')).toBeInTheDocument()
      expect(rideLoads()).toBe(2)
    })

    it("shows an error when the seats can't load", async () => {
      signIn()
      routes({ 'GET /api/requests/mine': jsonResponse(500, {}) })
      renderDashboard('/dashboard?view=seats')
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your requests.")
      expect(screen.queryByLabelText('Map')).not.toBeInTheDocument()
    })
  })

  it("shows an error when the rides can't load, without the map", async () => {
    signIn()
    routes({ 'GET /api/rides': jsonResponse(500, {}) })
    renderDashboard()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load rides. Check that the server is running and try again.")
    expect(screen.queryByLabelText('Map')).not.toBeInTheDocument()
  })

  describe('search', () => {
    it('does nothing for an empty search', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      await search()
      expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()
      expect(await listed()).toHaveLength(3)
    })

    it('matches typed text against ride names', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      await userEvent.type(screen.getByLabelText('From'), 'trans')
      await search()
      expect(await listed()).toEqual(['Transcona → University of Manitoba'])
      expect(screen.getByText('trans → University of Manitoba')).toBeInTheDocument()
    })

    it('finds rides near a picked address, nearest first', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      await userEvent.click(screen.getByRole('button', { name: 'Pick From' }))
      await search()

      expect(await listed()).toEqual(['Fort Richmond → University of Manitoba', 'St. Norbert → University of Manitoba'])
      expect(screen.getByText(`Near ${stubPlace.name} → University of Manitoba`)).toBeInTheDocument()
      expect(screen.getByText(`Map search: ${stubPlace.label}`)).toBeInTheDocument()
    })

    it('matches rides leaving that day, not before the time', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      fireEvent.change(screen.getByLabelText('Departure'), { target: { value: '2030-01-01T08:00' } })
      await search()

      expect(await listed()).toEqual(['Fort Richmond → University of Manitoba'])
      expect(screen.getByText(/^Anywhere → University of Manitoba · Jan 1, 8:00\sa\.m\.$/)).toBeInTheDocument()
    })

    it('offers to show every ride when nothing matches, and clears the search', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      await userEvent.type(screen.getByLabelText('From'), 'nowhere')
      await search()

      expect(screen.getByRole('status')).toHaveTextContent('Try a different route or time')
      await userEvent.click(screen.getByRole('button', { name: 'Show all rides' }))

      expect(await listed()).toHaveLength(3)
      expect(screen.getByLabelText('From')).toHaveValue('')
    })

    it('clears the search from its chip', async () => {
      signIn()
      routes()
      renderDashboard()
      await listed()
      await userEvent.type(screen.getByLabelText('From'), 'trans')
      await search()
      await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
      expect(await listed()).toHaveLength(3)
    })
  })
})
