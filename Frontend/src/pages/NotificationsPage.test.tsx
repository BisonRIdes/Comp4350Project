import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { UpdatesState } from '../hooks/useUpdates'
import type { RideRequestDetails } from '../lib/rideRequests'
import { renderPage, signIn, stubUpdates, testUser } from '../test/utils'
import NotificationsPage from './NotificationsPage'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn().mockResolvedValue(null) }))

function request(id: string, status: RideRequestDetails['status'], rider = 'alex', driver = 'sam'): RideRequestDetails {
  return {
    id,
    ride_id: `ride-${id}`,
    rider_id: 'u3',
    status,
    rider_username: rider,
    driver_username: driver,
    departure_time: '2030-01-01T08:00:00Z',
    origin_point: { type: 'Point', coordinates: [-97.2, 49.9] },
  }
}

function renderNotifications(overrides: Partial<UpdatesState> = {}, isDriver = false) {
  signIn({ ...testUser, is_driver: isDriver })
  const updates = stubUpdates(overrides)
  const view = renderPage(<NotificationsPage />, { path: '/notifications', updates })
  return { updates, ...view }
}

const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!

describe('NotificationsPage', () => {
  it('shows a placeholder while loading', () => {
    renderNotifications({ loading: true })
    expect(screen.getByLabelText('Loading notifications')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
  })

  it('shows an error above the lists', () => {
    renderNotifications({ error: "Couldn't check for new requests. Trying again shortly." })
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't check for new requests.")
    expect(screen.getByRole('heading', { level: 2, name: 'Updates on your requests' })).toBeInTheDocument()
  })

  it('shows riders only the answers to their requests', () => {
    renderNotifications()
    expect(screen.queryByRole('heading', { level: 2, name: 'New ride requests' })).not.toBeInTheDocument()
    expect(within(section('Updates on your requests')).getByRole('status')).toHaveTextContent(
      'No answers yet. When a driver accepts or declines your request, it shows up here.',
    )
  })

  it('shows drivers the requests waiting on their rides', () => {
    renderNotifications({ pendingRequests: [request('p1', 'pending', 'jo')] }, true)
    const waiting = section('New ride requests')
    expect(within(waiting).getByText('jo')).toBeInTheDocument()
    expect(within(waiting).getByRole('button', { name: 'Accept' })).toBeInTheDocument()
  })

  it('tells drivers when no requests are waiting', () => {
    renderNotifications({}, true)
    expect(within(section('New ride requests')).getByRole('status')).toHaveTextContent(
      'No requests waiting. New ones appear here automatically.',
    )
  })

  it('puts new answers first, latest arrival on top, and labels them', () => {
    renderNotifications({
      requestUpdates: [request('a', 'accepted', 'x', 'first'), request('b', 'declined', 'x', 'second'), request('c', 'accepted', 'x', 'third')],
      newDecisionIds: ['b', 'c'],
    })
    const cards = within(section('Updates on your requests')).getAllByRole('article')
    expect(cards.map((card) => card.querySelector('p')!.textContent)).toEqual([
      'third accepted your request',
      'second declined your request',
      'first accepted your request',
    ])
    expect(within(cards[0]).getByText('New')).toBeInTheDocument()
    expect(within(cards[2]).queryByText('New')).not.toBeInTheDocument()
  })

  it('marks unread answers as seen', () => {
    const { updates } = renderNotifications({ unreadDecisions: [request('a', 'accepted')], requestUpdates: [request('a', 'accepted')] })
    expect(updates.markDecisionsSeen).toHaveBeenCalledTimes(1)
  })

  it('does not mark anything when nothing is unread', () => {
    const { updates } = renderNotifications()
    expect(updates.markDecisionsSeen).not.toHaveBeenCalled()
  })

  it('treats a visitor who is not signed in as a rider', () => {
    renderPage(<NotificationsPage />, { path: '/notifications', updates: stubUpdates({ pendingRequests: [request('p1', 'pending')] }) })
    expect(screen.queryByRole('heading', { level: 2, name: 'New ride requests' })).not.toBeInTheDocument()
  })

  it.each([
    [1, '1 person to rate'],
    [4, '4 people to rate'],
  ])('reminds the user about %i to rate', (count, text) => {
    renderNotifications({ ratingsToRate: count })
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rate now →' })).toHaveAttribute('href', '/ratings')
  })

  it('has no rating reminder when nobody is left to rate', () => {
    renderNotifications()
    expect(screen.queryByRole('link', { name: 'Rate now →' })).not.toBeInTheDocument()
  })

  it('clears the "new" labels when leaving the page', () => {
    const { updates, unmount } = renderNotifications()
    expect(updates.clearNewDecisions).not.toHaveBeenCalled()
    unmount()
    expect(updates.clearNewDecisions).toHaveBeenCalledTimes(1)
  })
})
