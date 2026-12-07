import { describe, expect, it } from 'vitest'
import { expectApiError, jsonResponse, mockFetch } from '../test/utils'
import {
  fetchPendingRatings,
  fetchPeopleToRate,
  fetchUserRating,
  saveRating,
  type PendingRating,
  type RateablePerson,
  type Rating,
  type UserRating,
} from './ratings'

const rating: Rating = {
  id: 'g1',
  ride_id: 'r1',
  rater_id: 'u1',
  ratee_id: 'u2',
  ratee_role: 'driver',
  stars: 4,
  comment: 'Smooth ride',
  created_at: '2026-11-10T09:00:00Z',
  updated_at: '2026-11-10T09:00:00Z',
}

const sentBody = (fetchMock: ReturnType<typeof mockFetch>) => JSON.parse(fetchMock.mock.calls[0][1]!.body as string)

describe('saveRating', () => {
  it.each([201, 200])('returns the saved rating when the server answers %i', async (status) => {
    const fetchMock = mockFetch({ 'PUT /api/rides/r1/ratings/u2': jsonResponse(status, rating) })
    expect(await saveRating('r1', 'u2', 4, ' Smooth ride ')).toEqual(rating)
    expect(sentBody(fetchMock)).toEqual({ stars: 4, comment: 'Smooth ride' })
  })

  it('sends a blank comment as none', async () => {
    const fetchMock = mockFetch({ 'PUT /api/rides/r1/ratings/u2': jsonResponse(201, { ...rating, comment: null }) })
    await saveRating('r1', 'u2', 3, '   ')
    expect(sentBody(fetchMock)).toEqual({ stars: 3, comment: null })
  })

  it('throws the server message', async () => {
    mockFetch({ 'PUT /api/rides/r1/ratings/u2': jsonResponse(400, { detail: 'You cannot rate yourself' }) })
    await expectApiError(saveRating('r1', 'u2', 4, ''), 400, 'You cannot rate yourself')
  })
})

describe('fetchPeopleToRate', () => {
  it('returns everyone the user can rate on the ride', async () => {
    const people: RateablePerson[] = [{ user_id: 'u2', username: 'sam', role: 'driver', my_rating: null }]
    mockFetch({ 'GET /api/rides/r1/ratings/people': jsonResponse(200, people) })
    expect(await fetchPeopleToRate('r1')).toEqual(people)
  })

  it('throws a 403 when the user is not on the ride', async () => {
    mockFetch({ 'GET /api/rides/r1/ratings/people': jsonResponse(403, { detail: 'Not on this ride' }) })
    await expectApiError(fetchPeopleToRate('r1'), 403, 'Not on this ride')
  })
})

describe('fetchUserRating', () => {
  const summary: UserRating = {
    user_id: 'u2',
    as_driver: { average: 4.5, count: 2 },
    as_rider: { average: null, count: 0 },
    recent_comments: [],
  }

  it('asks for comments from both roles without a role', async () => {
    const fetchMock = mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, summary) })
    expect(await fetchUserRating('u2')).toEqual(summary)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/users/u2/rating')
  })

  it('asks for one role with ?role=', async () => {
    const fetchMock = mockFetch({ 'GET /api/users/u2/rating?role=driver': jsonResponse(200, summary) })
    await fetchUserRating('u2', 'driver')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/users/u2/rating?role=driver')
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(404, { detail: 'User not found' }) })
    await expectApiError(fetchUserRating('u2'), 404, 'User not found')
  })
})

describe('fetchPendingRatings', () => {
  it('returns the people left to rate', async () => {
    const pending: PendingRating[] = [
      { ride_id: 'r1', departure_time: '2026-11-10T08:00:00Z', user_id: 'u2', username: 'sam', role: 'driver', your_role: 'rider' },
    ]
    mockFetch({ 'GET /api/ratings/pending': jsonResponse(200, pending) })
    expect(await fetchPendingRatings()).toEqual(pending)
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/ratings/pending': jsonResponse(500, { detail: 'Database down' }) })
    await expectApiError(fetchPendingRatings(), 500, 'Database down')
  })
})
