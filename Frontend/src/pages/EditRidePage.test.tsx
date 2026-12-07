import { act, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reverseGeocode } from '../lib/geocode'
import { toLocalInputValue, type RideOut } from '../lib/rides'
import { stubPlace } from '../test/fixtures'
import { deferred, jsonResponse, mockFetch, renderPage, signIn, testUser } from '../test/utils'
import EditRidePage from './EditRidePage'

vi.mock('../components/AddressInput', () => import('../test/stubs'))
vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))

const GET = 'GET /api/rides/r1'
const PATCH = 'PATCH /api/rides/r1'
const DELETE = 'DELETE /api/rides/r1'
// "Your riders" loads who the driver can rate; none here unless a test says otherwise.
const PEOPLE = 'GET /api/rides/r1/ratings/people'
const noRiders = jsonResponse(200, [])

const ride: RideOut = {
  id: 'r1',
  driver_id: testUser.id,
  driver_username: testUser.username,
  departure_time: '2030-01-01T14:00:00Z',
  seats: 3,
  seats_left: 3,
  origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
}
const withRiders = (count: number): RideOut => ({ ...ride, seats_left: ride.seats - count })
const loadedDeparture = toLocalInputValue(new Date(ride.departure_time))

function renderEdit() {
  renderPage(<EditRidePage />, { path: '/rides/:rideId/edit', route: '/rides/r1/edit' })
}

async function renderLoaded(loaded: RideOut = ride, routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetchMock = mockFetch({ [GET]: jsonResponse(200, loaded), [PEOPLE]: noRiders, ...routes })
  renderEdit()
  await screen.findByRole('button', { name: /save/i })
  // The start's name is looked up after the form shows; let that finish too.
  await act(async () => {})
  return fetchMock
}

const save = () => userEvent.click(screen.getByRole('button', { name: /save/i }))
const patchBody = (fetchMock: ReturnType<typeof mockFetch>) =>
  JSON.parse(fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')![1]!.body as string)

beforeEach(() => {
  signIn()
  vi.mocked(reverseGeocode).mockResolvedValue('St. Vital')
})

describe('EditRidePage', () => {
  describe('loading', () => {
    it('shows a placeholder, then the ride in the form', async () => {
      const answer = deferred<Response>()
      mockFetch({ [GET]: () => answer.promise, [PEOPLE]: noRiders })
      renderEdit()
      expect(screen.getByLabelText('Loading ride')).toBeInTheDocument()

      answer.resolve(jsonResponse(200, ride))

      expect(await screen.findByDisplayValue('St. Vital')).toBe(screen.getByLabelText('Leaving from'))
      expect(screen.getByLabelText('Departure time')).toHaveValue(loadedDeparture)
      expect(screen.getByLabelText('Seats available')).toHaveValue(3)
      expect(screen.getByRole('button', { name: 'Open ride group chat' })).toBeInTheDocument()
      expect(reverseGeocode).toHaveBeenCalledWith([-97.2, 49.9])
    })

    it('leaves the start empty when its name cannot be looked up', async () => {
      vi.mocked(reverseGeocode).mockRejectedValue(new Error('offline'))
      await renderLoaded()
      expect(screen.getByLabelText('Leaving from')).toHaveValue('')
    })

    it('leaves the start empty when the ride has none', async () => {
      await renderLoaded({ ...ride, origin_point: undefined })
      expect(screen.getByLabelText('Leaving from')).toHaveValue('')
      expect(reverseGeocode).not.toHaveBeenCalled()
    })

    it('says when the ride does not exist', async () => {
      mockFetch({ [GET]: jsonResponse(404, { detail: 'Ride not found' }) })
      renderEdit()
      expect(await screen.findByRole('alert')).toHaveTextContent("This ride doesn't exist anymore.")
      expect(screen.getByRole('link', { name: 'Back to rides' })).toHaveAttribute('href', '/dashboard')
    })

    it("shows the server's message when loading fails", async () => {
      mockFetch({ [GET]: jsonResponse(500, { detail: 'Database down' }) })
      renderEdit()
      expect(await screen.findByRole('alert')).toHaveTextContent('Database down')
    })

    it('says when the server cannot be reached', async () => {
      mockFetch({
        [GET]: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      renderEdit()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Couldn't load this ride. Check that the server is running and try again.",
      )
    })

    it("won't edit someone else's ride", async () => {
      mockFetch({ [GET]: jsonResponse(200, { ...ride, driver_id: 'someone-else' }) })
      renderEdit()
      expect(await screen.findByRole('alert')).toHaveTextContent('You can only edit your own rides.')
      expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument()
    })
  })

  describe('saving', () => {
    it('says when nothing changed, without a request', async () => {
      const fetchMock = await renderLoaded()
      await save()
      expect(screen.getByRole('alert')).toHaveTextContent('Nothing changed yet.')
      // only the loading requests (the ride and "Your riders"), no save
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')).toHaveLength(0)
    })

    it('sends only the seats when only they changed, then goes to the dashboard', async () => {
      const answer = deferred<Response>()
      const fetchMock = await renderLoaded(ride, { [PATCH]: () => answer.promise })

      await userEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
      await save()

      expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
      expect(patchBody(fetchMock)).toEqual({ seats: 4 })

      answer.resolve(jsonResponse(200, ride))
      expect(await screen.findByText('Now at /dashboard')).toBeInTheDocument()
    })

    it('sends a new start and time', async () => {
      const fetchMock = await renderLoaded(ride, { [PATCH]: jsonResponse(200, ride) })

      await userEvent.click(screen.getByRole('button', { name: 'Pick Leaving from' }))
      fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '2031-02-03T09:30' } })
      await save()

      expect(patchBody(fetchMock)).toEqual({
        origin_point: { type: 'Point', coordinates: stubPlace.coordinates },
        origin_label: stubPlace.label,
        departure_time: new Date('2031-02-03T09:30').toISOString(),
      })
    })

    it('warns that riders will be emailed about a new time or start', async () => {
      await renderLoaded(withRiders(2))
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()

      fireEvent.change(screen.getByLabelText('Departure time'), { target: { value: '2031-02-03T09:30' } })
      expect(screen.getByText('You have 2 riders on this ride. Saving emails them the new time or starting point.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save and email 2 riders' })).toBeInTheDocument()
    })

    it('says "rider" for just one', async () => {
      await renderLoaded(withRiders(1))
      await userEvent.click(screen.getByRole('button', { name: 'Pick Leaving from' }))
      expect(screen.getByRole('button', { name: 'Save and email 1 rider' })).toBeInTheDocument()
    })

    it('needs a new start picked from the list', async () => {
      await renderLoaded()
      await userEvent.type(screen.getByLabelText('Leaving from'), ' Road')
      await save()
      expect(screen.getByText('Pick an address from the list so riders know exactly where to meet you.')).toBeInTheDocument()
    })

    it('needs a start when the box is cleared', async () => {
      await renderLoaded()
      await userEvent.clear(screen.getByLabelText('Leaving from'))
      await save()
      expect(screen.getByText('Enter where you are leaving from.')).toBeInTheDocument()

      await userEvent.type(screen.getByLabelText('Leaving from'), 'x')
      expect(screen.queryByText('Enter where you are leaving from.')).not.toBeInTheDocument()
    })

    it('keeps the same start when its name was never known', async () => {
      vi.mocked(reverseGeocode).mockResolvedValue(null)
      const fetchMock = await renderLoaded(ride, { [PATCH]: jsonResponse(200, ride) })
      await userEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
      await save()
      expect(patchBody(fetchMock)).toEqual({ seats: 4 })
    })

    it('checks the departure time', async () => {
      await renderLoaded()
      const departure = screen.getByLabelText('Departure time')

      fireEvent.change(departure, { target: { value: '' } })
      await save()
      expect(screen.getByText('Choose when you are leaving.')).toBeInTheDocument()

      fireEvent.change(departure, { target: { value: '2020-01-01T08:00' } })
      expect(screen.queryByText('Choose when you are leaving.')).not.toBeInTheDocument()
      await save()
      expect(screen.getByText('Pick a time in the future.')).toBeInTheDocument()
    })

    it.each([
      [403, { detail: 'Forbidden' }, 'You can only edit your own rides.'],
      [404, { detail: 'Not found' }, "This ride doesn't exist anymore."],
      [409, { detail: 'Seats cannot go below the 2 riders already accepted.' }, 'Seats cannot go below the 2 riders already accepted.'],
    ])('explains a %i', async (status, body, message) => {
      await renderLoaded(withRiders(2), { [PATCH]: jsonResponse(status, body) })
      await userEvent.click(screen.getByRole('button', { name: 'Remove a seat' }))
      await save()
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByRole('button', { name: /save/i })).toBeEnabled()
    })

    it('says when the server cannot be reached', async () => {
      await renderLoaded(ride, {
        [PATCH]: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      await userEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
      await save()
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server. Check your connection and try again.")
    })
  })

  describe('deleting', () => {
    it('asks first and can be called off', async () => {
      const fetchMock = await renderLoaded()
      await userEvent.click(screen.getByRole('button', { name: 'Delete ride' }))
      expect(screen.getByText("Delete this ride? This can't be undone.")).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Keep ride' }))
      expect(screen.getByRole('button', { name: 'Delete ride' })).toBeInTheDocument()
      // only the loading requests (the ride and "Your riders"), no delete
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(0)
    })

    it.each([
      [1, '1 rider has a seat.'],
      [2, '2 riders have a seat.'],
    ])('warns about %i accepted riders and refunds', async (count, text) => {
      await renderLoaded(withRiders(count))
      await userEvent.click(screen.getByRole('button', { name: 'Delete ride' }))
      expect(screen.getByText(new RegExp(`Cancel this ride\\? ${text} They'll be emailed, and anyone who paid gets a full refund\\.`))).toBeInTheDocument()
    })

    it('deletes and goes to the dashboard', async () => {
      const answer = deferred<Response>()
      await renderLoaded(ride, { [DELETE]: () => answer.promise })
      await userEvent.click(screen.getByRole('button', { name: 'Delete ride' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

      expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Keep ride' })).toBeDisabled()

      answer.resolve(new Response(null, { status: 204 }))
      expect(await screen.findByText('Now at /dashboard')).toBeInTheDocument()
    })

    it('goes to the dashboard when the ride is already gone', async () => {
      await renderLoaded(ride, { [DELETE]: jsonResponse(404, { detail: 'Not found' }) })
      await userEvent.click(screen.getByRole('button', { name: 'Delete ride' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
      expect(await screen.findByText('Now at /dashboard')).toBeInTheDocument()
    })

    it.each([
      [403, { detail: 'Forbidden' }, 'You can only delete your own rides.'],
      [409, { detail: 'The ride has already left.' }, 'The ride has already left.'],
    ])('explains a %i and closes the confirmation', async (status, body, message) => {
      await renderLoaded(ride, { [DELETE]: jsonResponse(status, body) })
      await userEvent.click(screen.getByRole('button', { name: 'Delete ride' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByRole('button', { name: 'Delete ride' })).toBeInTheDocument()
    })

    it('says when the server cannot be reached', async () => {
      await renderLoaded(ride, {
        [DELETE]: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      await userEvent.click(screen.getByRole('button', { name: 'Delete ride' }))
      await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server.")
    })
  })
})
