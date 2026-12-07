import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { UpdatesContext, type UpdatesState } from '../hooks/useUpdates'
import { getUser } from '../lib/auth'
import type { RideRequestDetails } from '../lib/rideRequests'
import { signIn, stubUpdates, testUser } from '../test/utils'
import { DashboardNavbar } from './DashboardNavbar'

const someRequest = { id: 'q1' } as RideRequestDetails

function renderNavbar(updates: UpdatesState = stubUpdates(), path = '/dashboard') {
  render(
    <UpdatesContext value={updates}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<p>login page</p>} />
          <Route path="*" element={<DashboardNavbar />} />
        </Routes>
      </MemoryRouter>
    </UpdatesContext>,
  )
}

const menuButton = () => screen.getByRole('button', { name: 'Account menu' })

describe('DashboardNavbar', () => {
  it('links to every app page and marks the current one', () => {
    signIn()
    renderNavbar(stubUpdates(), '/post-ride')
    expect(screen.getByRole('link', { name: 'BisonRides' })).toHaveAttribute('href', '/dashboard')
    expect(screen.getByRole('link', { name: 'Find Ride' })).toHaveAttribute('href', '/dashboard')
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications')
    expect(screen.getByRole('link', { name: 'Messages' })).toHaveAttribute('href', '/messages')
    expect(screen.getByRole('link', { name: 'Post Ride' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Find Ride' })).not.toHaveAttribute('aria-current')
  })

  it('counts waiting requests and unread answers on Notifications', () => {
    signIn()
    renderNavbar(stubUpdates({ pendingRequests: [someRequest], unreadDecisions: [someRequest, someRequest] }))
    // Checked by text, not accessible name: the name currently reads "Notifications3unread" (no space).
    expect(within(screen.getByRole('link', { name: /^Notifications/ })).getByText('3')).toBeInTheDocument()
  })

  it('shows no count when there is nothing new', () => {
    signIn()
    renderNavbar()
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.queryByText('unread')).not.toBeInTheDocument()
  })

  it('opens the account menu with who is signed in', async () => {
    signIn()
    renderNavbar()
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await userEvent.click(menuButton())

    expect(menuButton()).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByRole('menu')).getByText('Signed in as')).toBeInTheDocument()
    expect(within(screen.getByRole('menu')).getByText('bison')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveAttribute('href', '/profile')
    expect(screen.getByRole('menuitem', { name: 'Request history' })).toHaveAttribute('href', '/history')
  })

  it('leaves out the name when nobody is signed in', async () => {
    renderNavbar()
    await userEvent.click(menuButton())
    expect(screen.queryByText('Signed in as')).not.toBeInTheDocument()
  })

  it('closes the menu on a second click, Escape, an outside click or picking a link', async () => {
    signIn()
    renderNavbar()

    await userEvent.click(menuButton())
    await userEvent.click(menuButton())
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await userEvent.click(menuButton())
    await userEvent.keyboard('a')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await userEvent.click(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Profile' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Request history' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it.each([
    [1, 'person'],
    [3, 'people'],
  ])('counts %i %s to rate on the account menu and its link', async (count, noun) => {
    signIn()
    renderNavbar(stubUpdates({ ratingsToRate: count }))
    const button = screen.getByRole('button', { name: `Account menu, ${count} ${noun} to rate` })
    expect(within(button).getByText(String(count))).toBeInTheDocument()

    await userEvent.click(button)
    // Checked by text, not accessible name: the name currently reads "Rate your rides1person to rate" (no spaces).
    const link = screen.getByRole('menuitem', { name: /^Rate your rides/ })
    expect(link).toHaveAttribute('href', '/ratings')
    expect(within(link).getByText(`${noun} to rate`)).toBeInTheDocument()
  })

  it('hides the ratings count when there is nobody to rate', async () => {
    signIn()
    renderNavbar()
    expect(within(menuButton()).queryByText(/\d/)).not.toBeInTheDocument()
    await userEvent.click(menuButton())
    expect(screen.getByRole('menuitem', { name: 'Rate your rides' })).toBeInTheDocument()
  })

  it.each([
    [true, true],
    [false, false],
  ])('shows Payouts to drivers only (driver: %s)', async (isDriver, shown) => {
    signIn({ ...testUser, is_driver: isDriver })
    renderNavbar()
    await userEvent.click(menuButton())
    expect(screen.queryByRole('menuitem', { name: 'Payouts' }) !== null).toBe(shown)
  })

  it.each(['Rate your rides', 'Payouts'])('closes the menu after picking %s', async (name) => {
    signIn({ ...testUser, is_driver: true })
    renderNavbar()
    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('signs out and goes to the login page', async () => {
    signIn()
    renderNavbar()

    await userEvent.click(menuButton())
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    expect(getUser()).toBeNull()
    expect(screen.getByText('login page')).toBeInTheDocument()
  })
})
