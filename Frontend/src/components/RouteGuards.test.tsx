import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { saveSession } from '../lib/auth'
import { GuestOnly, RequireAuth } from './RouteGuards'

function LoginStub() {
  const location = useLocation()
  return <p>login page, from {(location.state as { from?: string } | null)?.from}</p>
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<GuestOnly><LoginStub /></GuestOnly>} />
        <Route path="/dashboard" element={<RequireAuth><p>dashboard</p></RequireAuth>} />
        <Route path="/rides/new" element={<RequireAuth><p>post a ride</p></RequireAuth>} />
      </Routes>
    </MemoryRouter>,
  )
}

const user = { id: 'u1', username: 'bison', email: 'bison@myumanitoba.ca', is_driver: true }

describe('RequireAuth', () => {
  it('sends a signed-out visitor to login and remembers where they were going', () => {
    renderAt('/rides/new')
    expect(screen.getByText('login page, from /rides/new')).toBeInTheDocument()
  })

  it('shows the page to a signed-in user', () => {
    saveSession('abc', user)
    renderAt('/rides/new')
    expect(screen.getByText('post a ride')).toBeInTheDocument()
  })
})

describe('GuestOnly', () => {
  it('sends a signed-in user from login to the dashboard', () => {
    saveSession('abc', user)
    renderAt('/login')
    expect(screen.getByText('dashboard')).toBeInTheDocument()
  })
})