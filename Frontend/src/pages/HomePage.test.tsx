import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { signIn } from '../test/utils'
import HomePage from './HomePage'

function renderHome() {
  render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  )
}

describe('HomePage', () => {
  it('introduces BisonRides and sends both calls to action to sign up', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'The commute to campus, shared.' })).toBeInTheDocument()
    for (const name of ['Find a ride', 'Offer a ride', 'Get started']) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/signup')
    }
  })

  it('previews rides, each linking to sign up', () => {
    renderHome()
    const tile = screen.getByRole('link', { name: /Transcona → U of M/ })
    expect(tile).toHaveAttribute('href', '/signup')
    expect(tile).toHaveTextContent('1 seat left')
    expect(screen.getByRole('link', { name: /St. Vital → U of M/ })).toHaveTextContent('2 seats left')
  })

  it('has every section the navigation links to', () => {
    const { container } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    )
    for (const id of ['rides', 'features', 'why', 'how']) {
      expect(container.querySelector(`#${id}`)).toBeInTheDocument()
    }
    expect(screen.getAllByRole('link', { name: 'How it works' })).toHaveLength(2) // navbar and footer
    expect(screen.getByRole('heading', { level: 2, name: 'On the road in three steps.' })).toBeInTheDocument()
  })

  it('offers log in and sign up when signed out', () => {
    renderHome()
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
  })

  it('offers the dashboard when signed in', () => {
    signIn()
    renderHome()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
  })
})
