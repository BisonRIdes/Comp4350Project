import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { UserRating } from '../lib/ratings'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { RatingSummary } from './RatingSummary'

const rated: UserRating = {
  user_id: 'u2',
  as_driver: { average: 4.56, count: 12 },
  as_rider: { average: 5, count: 1 },
  recent_comments: [
    { stars: 5, comment: 'Always on time', role: 'driver', updated_at: '2026-11-28T12:00:00' },
    { stars: 3, comment: 'Ran a bit late', role: 'rider', updated_at: '2026-11-02T12:00:00' },
  ],
}
const unrated: UserRating = {
  user_id: 'u2',
  as_driver: { average: null, count: 0 },
  as_rider: { average: null, count: 0 },
  recent_comments: [],
}

const card = (label: string) => screen.getByText(label).parentElement!

beforeEach(() => {
  failOnConsoleError()
})

describe('RatingSummary', () => {
  it('shows a placeholder while loading', () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/users/u2/rating': () => answer.promise })
    render(<RatingSummary userId="u2" />)
    expect(screen.getByRole('heading', { level: 2, name: 'Your ratings' })).toBeInTheDocument()
    expect(screen.getByLabelText('Loading ratings')).toBeInTheDocument()
  })

  it('shows driver and rider averages and the newest comments from both roles', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, rated) })
    render(<RatingSummary userId="u2" />)

    expect(await screen.findByRole('heading', { level: 3, name: 'Recent comments' })).toBeInTheDocument()
    expect(card('As a driver')).toHaveTextContent('4.6 out of 5(12 ratings)')
    expect(card('As a rider')).toHaveTextContent('5.0 out of 5(1 rating)')

    const comments = screen.getAllByRole('listitem')
    expect(comments).toHaveLength(2)
    expect(comments[0]).toHaveTextContent('5 of 5 starsas a driver · Nov 28“Always on time”')
    expect(comments[1]).toHaveTextContent('3 of 5 starsas a rider · Nov 2“Ran a bit late”')
  })

  it('shows "New" for each role and no comments before anyone has rated', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, unrated) })
    render(<RatingSummary userId="u2" title="Ratings" />)

    expect(await screen.findByText('No comments yet.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Ratings' })).toBeInTheDocument()
    for (const label of ['As a driver', 'As a rider']) {
      expect(within(card(label)).getByText('New')).toBeInTheDocument()
      expect(within(card(label)).getByText('No ratings yet')).toBeInTheDocument()
    }
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('treats an average with no ratings as new', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, { ...unrated, as_driver: { average: 4, count: 0 } }) })
    render(<RatingSummary userId="u2" />)
    await screen.findByText('As a driver')
    expect(within(card('As a driver')).getByText('New')).toBeInTheDocument()
  })

  it('names the role when showing only one', async () => {
    const fetchMock = mockFetch({
      'GET /api/users/u2/rating?role=driver': jsonResponse(200, { ...rated, recent_comments: rated.recent_comments.slice(0, 1) }),
    })
    render(<RatingSummary userId="u2" role="driver" />)

    expect(await screen.findByRole('heading', { level: 3, name: 'Recent comments as a driver' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('5 of 5 starsNov 28“Always on time”')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/users/u2/rating?role=driver')
  })

  it('says when there are no comments in that role', async () => {
    mockFetch({ 'GET /api/users/u2/rating?role=rider': jsonResponse(200, unrated) })
    render(<RatingSummary userId="u2" role="rider" />)
    expect(await screen.findByText('No comments as a rider yet.')).toBeInTheDocument()
  })

  it('shows an error when the summary cannot be loaded', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(500, {}) })
    render(<RatingSummary userId="u2" />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load ratings. Try again later.")
  })

  it('shows an error when the server sends no summary', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, null) })
    render(<RatingSummary userId="u2" />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load ratings. Try again later.")
  })
})
