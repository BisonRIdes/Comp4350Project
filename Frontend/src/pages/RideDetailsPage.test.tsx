import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRoutes } from '../hooks/useRoutes'
import { reverseGeocode } from '../lib/geocode'
import type { RideRequestDetails } from '../lib/rideRequests'
import type { RideOut } from '../lib/rides'
import { stubPlace } from '../test/fixtures'
import { deferred, jsonResponse, mockFetch, renderPage, signIn, stubUpdates, testUser } from '../test/utils'
import RideDetailsPage from './RideDetailsPage'

vi.mock('../components/AddressInput', () => import('../test/stubs'))
vi.mock('../components/LazyRideMap', () => import('../test/stubs'))
vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))
// Routing (OSRM) is map code and out of scope: routes come from the test, formatting is kept simple.
vi.mock('../hooks/useRoutes', () => ({ useRoutes: vi.fn() }))
vi.mock('../lib/routing', () => ({
  formatDistance: (km: number) => `${km.toFixed(1)} km`,
  formatDuration: (min: number) => `${min} min`,
}))

const GET = 'GET /api/rides/r1'
const DETOURS = 'GET /api/rides/r1/detours'
const MINE = 'GET /api/requests/mine'
const PEOPLE = 'GET /api/rides/r1/ratings/people'

const START: [number, number] = [-97.2, 49.9]
const ride: RideOut = {
  id: 'r1',
  driver_id: 'u2',
  driver_username: 'sam',
  departure_time: '2030-01-01T08:15',
  seats: 3,
  seats_left: 2,
  origin_point: { type: 'Point', coordinates: START },
  price_cents: 550,
}
const ownRide: RideOut = { ...ride, driver_id: testUser.id, driver_username: testUser.username }

const pendingRequest: RideRequestDetails = {
  id: 'q1',
  ride_id: 'r1',
  rider_id: 'u3',
  status: 'pending',
  rider_username: 'alex',
  driver_username: testUser.username,
  departure_time: ownRide.departure_time,
  origin_point: { type: 'Point', coordinates: START },
  detour_point: { type: 'Point', coordinates: stubPlace.coordinates },
}

const detours = (...points: [number, number][]) =>
  jsonResponse(200, {
    ride_id: 'r1',
    detours: points.map((coordinates, i) => ({ owner_id: `rider${i}`, detour_point: { type: 'Point', coordinates } })),
  })

function routes(overrides: Parameters<typeof mockFetch>[0] = {}) {
  return mockFetch({
    [GET]: jsonResponse(200, ride),
    [DETOURS]: jsonResponse(403, { detail: 'Not on this ride' }),
    [MINE]: jsonResponse(200, []),
    ...overrides,
  })
}

function renderDetails({ route = '/rides/r1', state, pending = [] }: { route?: string; state?: unknown; pending?: RideRequestDetails[] } = {}) {
  const updates = stubUpdates({ pendingRequests: pending })
  renderPage(<RideDetailsPage />, { path: '/rides/:rideId', route, state, updates })
  return updates
}

// Route length and time by number of stops: start → campus, or start → pickup → campus.
function stubRoutes(withPickupKm = 12.5, withPickupMin = 19) {
  vi.mocked(useRoutes).mockReturnValue((stops) =>
    stops.length === 2
      ? { distanceKm: 10, durationMin: 15, path: [] }
      : { distanceKm: withPickupKm, durationMin: withPickupMin, path: [] },
  )
}

const summary = () => screen.getByText(/seats? left|Full/)

beforeEach(() => {
  signIn()
  vi.mocked(reverseGeocode).mockImplementation(async ([lng]) => (lng === START[0] ? 'St. Vital' : lng === stubPlace.coordinates[0] ? 'Pembina Hwy' : null))
  stubRoutes()
})

describe('RideDetailsPage', () => {
  it('shows a placeholder, then the ride', async () => {
    const answer = deferred<Response>()
    routes({ [GET]: () => answer.promise })
    renderDetails()
    expect(screen.getByLabelText('Loading ride')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Ride to campus.' })).toBeInTheDocument()

    answer.resolve(jsonResponse(200, ride))

    expect(await screen.findByText('St. Vital → University of Manitoba')).toBeInTheDocument()
    expect(screen.getByText(/Tue, Jan 1, 8:15\sa\.m\./)).toBeInTheDocument()
    // "Driven by" text, then the driver's name as a button that opens their profile card
    expect(screen.getByText(/^Driven by/)).toHaveTextContent('Driven by sam')
    expect(screen.getByRole('button', { name: 'sam' })).toBeInTheDocument()
    expect(summary()).toHaveTextContent('2 seats left · $5.50 per seat')
    expect(screen.getByRole('button', { name: 'Map dot r1' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to rides' })).toHaveAttribute('href', '/dashboard')
  })

  it('says when the ride does not exist, with a way back', async () => {
    routes({ [GET]: jsonResponse(404, {}) })
    renderDetails()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("This ride doesn't exist anymore.")
    expect(within(alert).getByRole('link', { name: 'Back to rides' })).toHaveAttribute('href', '/dashboard')
  })

  it.each([
    ['?from=notifications', undefined],
    ['', { from: 'notifications' }],
  ])('goes back to notifications when opened from there (%s)', async (search, state) => {
    routes()
    renderDetails({ route: `/rides/r1${search}`, state })
    expect(await screen.findByRole('link', { name: 'Back to notifications' })).toHaveAttribute('href', '/notifications')
  })

  describe('for a rider', () => {
    it('requests a seat at the picked pickup spot', async () => {
      const answer = deferred<Response>()
      const fetchMock = routes({ 'POST /api/rides/r1/requests': () => answer.promise })
      renderDetails()
      expect(await screen.findByLabelText('Checking your requests')).toBeInTheDocument()

      await userEvent.click(await screen.findByRole('button', { name: 'Pick Pick me up at' }))
      expect(screen.getByLabelText('Pick me up at')).toHaveValue(stubPlace.label)
      await userEvent.click(screen.getByRole('button', { name: 'Request seat' }))

      expect(screen.getByRole('button', { name: 'Requesting…' })).toBeDisabled()
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
      expect(JSON.parse(post[1]!.body as string)).toEqual({ detour_point: { type: 'Point', coordinates: stubPlace.coordinates } })

      answer.resolve(jsonResponse(201, {}))
      expect(await screen.findByRole('status')).toHaveTextContent('Request sent. The driver will answer soon.')
    })

    it('asks for a pickup spot', async () => {
      routes()
      renderDetails()
      await userEvent.click(await screen.findByRole('button', { name: 'Request seat' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Enter where you want to be picked up.')
    })

    it('shows why a request failed', async () => {
      routes({ 'POST /api/rides/r1/requests': jsonResponse(400, { detail: 'Full' }) })
      renderDetails()
      await userEvent.click(await screen.findByRole('button', { name: 'Pick Pick me up at' }))
      await userEvent.type(screen.getByLabelText('Pick me up at'), '!')
      // Typing after picking drops the picked place; put it back.
      await userEvent.click(screen.getByRole('button', { name: 'Pick Pick me up at' }))
      await userEvent.click(screen.getByRole('button', { name: 'Request seat' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('This ride is full.')
    })

    it.each([
      ['pending', 'Request sent. The driver will answer soon.'],
      ['declined', 'The driver declined this request.'],
    ])('shows a %s request instead of the button', async (status, message) => {
      routes({ [MINE]: jsonResponse(200, [{ ...pendingRequest, status }]) })
      renderDetails()
      expect(await screen.findByRole('status')).toHaveTextContent(message)
      expect(screen.queryByRole('button', { name: 'Request seat' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Open ride group chat' })).not.toBeInTheDocument()
    })

    it('offers the group chat once accepted, and shows the pickups', async () => {
      routes({
        [MINE]: jsonResponse(200, [{ ...pendingRequest, status: 'accepted' }]),
        [DETOURS]: detours(stubPlace.coordinates),
        // accepted riders can rate the people on the ride; here only the driver, not rated yet
        [PEOPLE]: jsonResponse(200, [{ user_id: 'u2', username: 'sam', role: 'driver', my_rating: null }]),
      })
      renderDetails()
      expect(await screen.findByRole('status')).toHaveTextContent('The driver accepted your request.')
      expect(screen.getByRole('button', { name: 'Open ride group chat' })).toBeInTheDocument()
      expect(await screen.findByText(/1 rider joined/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Map dot r1 with 1 pickups' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Rate people on this ride' })).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Rate sam' })).toBeInTheDocument()
    })

    it('says a full ride is full', async () => {
      routes({ [GET]: jsonResponse(200, { ...ride, seats_left: 0, price_cents: null }) })
      renderDetails()
      expect(await screen.findByRole('status')).toHaveTextContent('This ride is full.')
      expect(summary()).toHaveTextContent(/^Full$/)
    })

    it('still shows its request on a full ride', async () => {
      routes({ [GET]: jsonResponse(200, { ...ride, seats_left: 0 }), [MINE]: jsonResponse(200, [pendingRequest]) })
      renderDetails()
      expect(await screen.findByRole('status')).toHaveTextContent('Request sent.')
    })
  })

  describe('for the driver', () => {
    it('offers to edit instead of requesting', async () => {
      const fetchMock = routes({ [GET]: jsonResponse(200, { ...ownRide, seats_left: 1 }), [DETOURS]: detours([-97.3, 49.95], [-97.1, 49.85]) })
      renderDetails()
      expect(await screen.findByText('This is your ride.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Edit ride' })).toHaveAttribute('href', '/rides/r1/edit')
      expect(await screen.findByText(/2 riders joined/)).toHaveTextContent('1 seat left · $5.50 per seat · 2 riders joined')
      expect(screen.queryByRole('button', { name: 'Request seat' })).not.toBeInTheDocument()
      expect(fetchMock.mock.calls.some(([url]) => url === '/api/requests/mine')).toBe(false)
    })
  })

  describe('previewing a request from notifications', () => {
    const previewRoute = '/rides/r1?request=q1'

    it('shows the rider, the pickup and the detour it adds', async () => {
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, pending: [pendingRequest] })

      const section = await screen.findByRole('region', { name: 'Rider request details' })
      expect(screen.getByRole('heading', { level: 1, name: 'Preview ride.' })).toBeInTheDocument()
      expect(screen.getByText('Existing ride details')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Back to notifications' })).toBeInTheDocument()
      expect(within(section).getByText('alex')).toBeInTheDocument()
      expect(await within(section).findByText('Pembina Hwy')).toBeInTheDocument()
      expect(within(section).getByText(/from your starting point/)).toHaveTextContent(/^\d+\.\d km from your starting point$/)
      expect(within(section).getByText(/Total route with pickup/)).toHaveTextContent(
        'Total route with pickup: 12.5 km, about 19 min · +2.5 km, +4 min detour',
      )
      expect(screen.getByRole('button', { name: 'Map dot r1 with 1 pickups' })).toBeInTheDocument()
    })

    it('says when the pickup is right along the route', async () => {
      stubRoutes(10.1, 15)
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, pending: [pendingRequest] })
      expect(await screen.findByText(/Total route with pickup/)).toHaveTextContent('Total route with pickup: 10.1 km, about 15 min · Right along your route')
    })

    it('leaves out the minutes when the detour adds none', async () => {
      stubRoutes(11, 15)
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, pending: [pendingRequest] })
      expect(await screen.findByText(/Total route with pickup/)).toHaveTextContent(/· \+1\.0 km detour$/)
    })

    it('shows coordinates while the pickup has no name, and no route until it loads', async () => {
      vi.mocked(reverseGeocode).mockResolvedValue(null)
      vi.mocked(useRoutes).mockReturnValue(() => null)
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, pending: [pendingRequest] })
      expect(await screen.findByText('49.8200, -97.1500')).toBeInTheDocument()
      expect(screen.queryByText(/Total route with pickup/)).not.toBeInTheDocument()
    })

    it('says when the pickup spot is unknown', async () => {
      routes({ [GET]: jsonResponse(200, { ...ownRide, origin_point: undefined }), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, pending: [{ ...pendingRequest, detour_point: null }] })
      expect(await screen.findByText('Pickup location unavailable')).toBeInTheDocument()
      expect(screen.queryByText(/from your starting point/)).not.toBeInTheDocument()
    })

    it('uses the request passed along when it is no longer pending', async () => {
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, state: { from: 'notifications', request: pendingRequest } })
      expect(await screen.findByRole('region', { name: 'Rider request details' })).toBeInTheDocument()
    })

    it('shows just the ride when the request is gone', async () => {
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours() })
      renderDetails({ route: previewRoute, state: { request: { ...pendingRequest, id: 'other' } } })
      expect(await screen.findByText('This is your ride.')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Rider request details' })).not.toBeInTheDocument()
    })

    it('accepts the rider and counts the seat as taken', async () => {
      const answer = deferred<Response>()
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours(), 'PATCH /api/requests/q1/accept': () => answer.promise })
      const updates = renderDetails({ route: previewRoute, pending: [pendingRequest] })

      await userEvent.click(await screen.findByRole('button', { name: 'Accept' }))
      expect(screen.getByRole('button', { name: 'Accepting…' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled()

      answer.resolve(jsonResponse(200, {}))
      expect(await screen.findByText('alex has been added to your ride.')).toBeInTheDocument()
      expect(updates.refresh).toHaveBeenCalled()
      expect(summary()).toHaveTextContent('1 seat left · $5.50 per seat · 1 rider joined')
      expect(screen.getByRole('button', { name: 'Map dot r1 with 1 pickups' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    })

    it('declines the rider and drops their pickup from the map', async () => {
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours(), 'PATCH /api/requests/q1/decline': jsonResponse(200, {}) })
      renderDetails({ route: previewRoute, pending: [pendingRequest] })

      await userEvent.click(await screen.findByRole('button', { name: 'Decline' }))

      expect(await screen.findByText("You declined alex's request.")).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Map dot r1' })).toBeInTheDocument()
      expect(summary()).toHaveTextContent('2 seats left · $5.50 per seat')
    })

    it('shows why answering failed and keeps the buttons', async () => {
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours(), 'PATCH /api/requests/q1/accept': jsonResponse(409, {}) })
      renderDetails({ route: previewRoute, pending: [pendingRequest] })
      await userEvent.click(await screen.findByRole('button', { name: 'Accept' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('This request was already answered.')
      expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled()
    })

    it('orders pickups furthest from campus first, replacing the rider’s old one', async () => {
      routes({ [GET]: jsonResponse(200, ownRide), [DETOURS]: detours([-97.3, 49.95], [-97.1, 49.85]) })
      renderDetails({ route: previewRoute, pending: [{ ...pendingRequest, rider_id: 'rider0' }] })
      // rider0 already had a pickup; the preview replaces it instead of adding a third.
      expect(await screen.findByRole('button', { name: 'Map dot r1 with 2 pickups' })).toBeInTheDocument()
    })
  })
})
