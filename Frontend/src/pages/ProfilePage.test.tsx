import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { UpdatesContext } from '../hooks/useUpdates'
import { getUser } from '../lib/auth'
import { signIn, stubUpdates, testUser } from '../test/utils'
import ProfilePage from './ProfilePage'

function renderPage() {
  render(
    <UpdatesContext value={stubUpdates()}>
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/login" element={<p>login page</p>} />
        </Routes>
      </MemoryRouter>
    </UpdatesContext>,
  )
}

const detail = (label: string) => screen.getByText(label).nextElementSibling

describe('ProfilePage', () => {
  it("shows a rider's details", () => {
    signIn()
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Your profile.' })).toBeInTheDocument()
    expect(detail('Username')).toHaveTextContent('bison')
    expect(detail('Email')).toHaveTextContent('bison@myumanitoba.ca')
    expect(detail('Account type')).toHaveTextContent('Rider')
  })

  it('shows a driver as able to find rides too', () => {
    signIn({ ...testUser, is_driver: true })
    renderPage()
    expect(detail('Account type')).toHaveTextContent('Driver (can also find rides)')
  })

  it('shows dashes when nobody is signed in', () => {
    renderPage()
    expect(detail('Username')).toHaveTextContent('—')
    expect(detail('Email')).toHaveTextContent('—')
  })

  it('signs out and goes to the login page', async () => {
    signIn()
    renderPage()
    // The navbar's menu has its own Sign out; this is the one on the page.
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(getUser()).toBeNull()
    expect(screen.getByText('login page')).toBeInTheDocument()
  })
})
