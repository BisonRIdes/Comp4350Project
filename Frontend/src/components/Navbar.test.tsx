import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getUser } from '../lib/auth'
import { signIn } from '../test/utils'
import { Navbar } from './Navbar'

function renderNavbar() {
  render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>,
  )
}

describe('Navbar', () => {
  it('shows the home page sections', () => {
    renderNavbar()
    for (const [name, href] of [
      ['Rides', '#rides'],
      ['Features', '#features'],
      ['Why BisonRides', '#why'],
      ['How it works', '#how'],
    ]) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
    }
  })

  it('offers log in and sign up when signed out', () => {
    renderNavbar()
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  it('offers the dashboard and log out when signed in', () => {
    signIn()
    renderNavbar()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
  })

  it('logs out in place, clearing the session', async () => {
    signIn()
    renderNavbar()

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }))

    expect(getUser()).toBeNull()
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign up' })).toBeInTheDocument()
  })

  it('turns translucent once the page scrolls', () => {
    renderNavbar()
    const header = screen.getByRole('banner')
    expect(header).toHaveClass('bg-white')

    window.scrollY = 20
    fireEvent.scroll(window)
    expect(header).toHaveClass('backdrop-blur-xl')

    window.scrollY = 0
    fireEvent.scroll(window)
    expect(header).not.toHaveClass('backdrop-blur-xl')
  })
})
