import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RateablePerson, Rating } from '../lib/ratings'
import { failOnConsoleError, jsonResponse, mockFetch, renderPage, stubUpdates } from '../test/utils'
import { RateOnRide } from './RateOnRide'

const PEOPLE = 'GET /api/rides/r1/ratings/people'

const rating: Rating = {
  id: 'g1',
  ride_id: 'r1',
  rater_id: 'u1',
  ratee_id: 'u2',
  ratee_role: 'rider',
  stars: 4,
  comment: 'Friendly',
  created_at: '2026-11-10T09:00:00Z',
  updated_at: '2026-11-10T09:00:00Z',
}
const amy: RateablePerson = { user_id: 'u2', username: 'amy', role: 'rider', my_rating: null }
const sam: RateablePerson = { user_id: 'u3', username: 'sam', role: 'driver', my_rating: { ...rating, ratee_id: 'u3', comment: null } }

function renderRate(props: Partial<Parameters<typeof RateOnRide>[0]> = {}) {
  const updates = stubUpdates()
  renderPage(<RateOnRide rideId="r1" emptyMessage="Nobody to rate." {...props} />, { updates })
  return updates
}

beforeEach(() => {
  failOnConsoleError()
})

describe('RateOnRide', () => {
  it('shows a placeholder, then everyone on the ride with how they were rated', async () => {
    mockFetch({ [PEOPLE]: jsonResponse(200, [amy, sam]) })
    renderRate({ title: 'Your riders', description: 'Rate them after the ride.' })

    expect(screen.getByLabelText('Loading people to rate')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Your riders' })).toBeInTheDocument()
    expect(screen.getByText('Rate them after the ride.')).toBeInTheDocument()

    const [amyRow, samRow] = await screen.findAllByRole('listitem')
    expect(amyRow).toHaveTextContent('Rider · not rated yet')
    expect(within(amyRow).getByRole('button', { name: 'Rate amy' })).toHaveAttribute('aria-expanded', 'false')
    expect(samRow).toHaveTextContent('You rated4 of 5 stars')
    expect(samRow).not.toHaveTextContent('“')
    expect(within(samRow).getByRole('button', { name: 'Edit sam' })).toBeInTheDocument()
  })

  it('shows the empty message when there is nobody to rate', async () => {
    mockFetch({ [PEOPLE]: jsonResponse(200, []) })
    renderRate()
    expect(await screen.findByRole('status')).toHaveTextContent('Nobody to rate.')
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('shows an error when the list cannot be loaded', async () => {
    mockFetch({ [PEOPLE]: jsonResponse(404, {}) })
    renderRate()
    expect(await screen.findByRole('alert')).toHaveTextContent('This ride no longer exists.')
  })

  it('opens one form at a time and closes it on Cancel', async () => {
    mockFetch({ [PEOPLE]: jsonResponse(200, [amy, sam]) })
    renderRate()
    await userEvent.click(await screen.findByRole('button', { name: 'Rate amy' }))
    expect(screen.getByRole('group', { name: 'Your rating of amy' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rate amy' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Edit sam' }))
    expect(screen.queryByRole('group', { name: 'Your rating of amy' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
  })

  it('shows the new rating after a save, closes the form and refreshes the badge', async () => {
    mockFetch({ [PEOPLE]: jsonResponse(200, [amy]), 'PUT /api/rides/r1/ratings/u2': jsonResponse(201, rating) })
    const onSaved = vi.fn()
    const updates = renderRate({ onSaved })

    await userEvent.click(await screen.findByRole('button', { name: 'Rate amy' }))
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    await userEvent.type(screen.getByRole('textbox', { name: /Comment/ }), 'Friendly')
    await userEvent.click(screen.getByRole('button', { name: 'Save rating' }))

    expect(await screen.findByRole('button', { name: 'Edit amy' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('You rated4 of 5 stars· “Friendly”')
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(onSaved).toHaveBeenCalledWith(rating)
    expect(updates.refresh).toHaveBeenCalledTimes(1)
  })

  it('saves without an onSaved', async () => {
    mockFetch({ [PEOPLE]: jsonResponse(200, [amy]), 'PUT /api/rides/r1/ratings/u2': jsonResponse(201, rating) })
    const updates = renderRate()
    await userEvent.click(await screen.findByRole('button', { name: 'Rate amy' }))
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save rating' }))
    expect(await screen.findByRole('button', { name: 'Edit amy' })).toBeInTheDocument()
    expect(updates.refresh).toHaveBeenCalledTimes(1)
  })
})
