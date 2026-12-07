import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PendingRating, RateablePerson, Rating } from '../lib/ratings'
import { deferred, failOnConsoleError, jsonResponse, mockFetch, renderPage, signIn } from '../test/utils'
import RatingsPage from './RatingsPage'

const PENDING = 'GET /api/ratings/pending'

// No Z, so the times are local and the labels are the same in any time zone.
const amy: PendingRating = {
  ride_id: 'r1',
  departure_time: '2026-11-10T08:15',
  user_id: 'u2',
  username: 'amy',
  role: 'rider',
  your_role: 'driver',
}
const jo: PendingRating = { ...amy, user_id: 'u3', username: 'jo' }
const sam: PendingRating = { ...amy, ride_id: 'r2', departure_time: '2026-11-12T17:30', user_id: 'u4', username: 'sam', role: 'driver', your_role: 'rider' }

const rateable = (person: PendingRating, my_rating: Rating | null = null): RateablePerson => ({
  user_id: person.user_id,
  username: person.username,
  role: person.role,
  my_rating,
})
const savedFor = (person: PendingRating): Rating => ({
  id: `g-${person.user_id}`,
  ride_id: person.ride_id,
  rater_id: 'u1',
  ratee_id: person.user_id,
  ratee_role: person.role,
  stars: 5,
  comment: null,
  created_at: '2026-11-13T09:00:00Z',
  updated_at: '2026-11-13T09:00:00Z',
})

function renderRatings() {
  renderPage(<RatingsPage />, { path: '/ratings' })
}

// Each ride row has one Open or Close button; the people inside an open ride are list items too.
const rides = () => screen.getAllByRole('button', { name: /^(Open|Close)$/ }).map((button) => button.closest('li')!)
const rideRow = (time: RegExp) => screen.getByText(time).closest('li')!

async function rate(name: string) {
  await userEvent.click(await screen.findByRole('button', { name: `Rate ${name}` }))
  await userEvent.click(screen.getByRole('radio', { name: '5 stars' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save rating' }))
}

beforeEach(() => {
  failOnConsoleError()
  signIn()
})

describe('RatingsPage', () => {
  it('shows a placeholder while loading', () => {
    const answer = deferred<Response>()
    mockFetch({ [PENDING]: () => answer.promise })
    renderRatings()
    expect(screen.getByRole('heading', { level: 1, name: 'Rate your rides.' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Loading rides to rate' })).toBeInTheDocument()
  })

  it('says when there is nobody left to rate', async () => {
    mockFetch({ [PENDING]: jsonResponse(200, []) })
    renderRatings()
    expect(await screen.findByRole('status')).toHaveTextContent("You're all caught up.")
  })

  it('shows an error when the list cannot be loaded', async () => {
    mockFetch({ [PENDING]: jsonResponse(500, {}) })
    renderRatings()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your rides to rate.")
  })

  it('lists rides newest first with the user’s part and who is left', async () => {
    mockFetch({ [PENDING]: jsonResponse(200, [sam, amy, jo]) })
    renderRatings()

    await screen.findByText(/Thu, Nov 12, 5:30\sp\.m\./)
    expect(rides().map((ride) => ride.textContent)).toEqual([
      expect.stringMatching(/^Thu, Nov 12.*You rode · 1 person to rate · View ride/),
      expect.stringMatching(/^Tue, Nov 10.*You drove · 2 people to rate · View ride/),
    ])
    expect(within(rideRow(/Nov 10/)).getByRole('link', { name: 'View ride' })).toHaveAttribute('href', '/rides/r1')
  })

  it('opens a ride to show everyone on it, and closes it again', async () => {
    mockFetch({ [PENDING]: jsonResponse(200, [amy, jo]), 'GET /api/rides/r1/ratings/people': jsonResponse(200, [rateable(amy), rateable(jo)]) })
    renderRatings()

    const open = await screen.findByRole('button', { name: 'Open' })
    expect(open).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(open)

    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('button', { name: 'Rate amy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rate jo' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('button', { name: 'Rate amy' })).not.toBeInTheDocument()
  })

  it('counts down as people are rated', async () => {
    mockFetch({
      [PENDING]: jsonResponse(200, [amy, jo]),
      'GET /api/rides/r1/ratings/people': jsonResponse(200, [rateable(amy), rateable(jo)]),
      'PUT /api/rides/r1/ratings/u2': jsonResponse(201, savedFor(amy)),
    })
    renderRatings()
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }))

    await rate('amy')

    expect(await screen.findByRole('button', { name: 'Edit amy' })).toBeInTheDocument()
    expect(rideRow(/Nov 10/)).toHaveTextContent('You drove · 1 person to rate')
  })

  it('keeps an open ride in place after its last person is rated, until it is closed', async () => {
    mockFetch({
      [PENDING]: jsonResponse(200, [sam, amy]),
      'GET /api/rides/r1/ratings/people': jsonResponse(200, [rateable(amy)]),
      'PUT /api/rides/r1/ratings/u2': jsonResponse(201, savedFor(amy)),
    })
    renderRatings()
    await screen.findByText(/Nov 10/)
    await userEvent.click(within(rideRow(/Nov 10/)).getByRole('button', { name: 'Open' }))

    await rate('amy')

    expect(await screen.findByRole('button', { name: 'Edit amy' })).toBeInTheDocument()
    expect(rides().map((ride) => ride.textContent)).toEqual([
      expect.stringMatching(/^Thu, Nov 12.*1 person to rate/),
      expect.stringMatching(/^Tue, Nov 10.*Everyone rated/),
    ])

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText(/Nov 10/)).not.toBeInTheDocument()
    expect(rides()).toHaveLength(1)
  })

  it('puts an open, fully rated ride back in time order', async () => {
    mockFetch({
      [PENDING]: jsonResponse(200, [sam, amy]),
      'GET /api/rides/r2/ratings/people': jsonResponse(200, [rateable(sam)]),
      'PUT /api/rides/r2/ratings/u4': jsonResponse(201, savedFor(sam)),
    })
    renderRatings()
    await screen.findByText(/Nov 12/)
    await userEvent.click(within(rideRow(/Nov 12/)).getByRole('button', { name: 'Open' }))

    await rate('sam')

    expect(await screen.findByRole('button', { name: 'Edit sam' })).toBeInTheDocument()
    expect(rides().map((ride) => ride.textContent)).toEqual([
      expect.stringMatching(/^Thu, Nov 12.*Everyone rated/),
      expect.stringMatching(/^Tue, Nov 10.*1 person to rate/),
    ])
  })
})
