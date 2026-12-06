import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getToken, getUser } from '../lib/auth'
import { deferred, jsonResponse, mockFetch, testUser } from '../test/utils'
import LoginPage from './LoginPage'

const LOGIN = 'POST /api/auth/login'

function Landed() {
  const location = useLocation()
  return <p>landed on {location.pathname}, from {(location.state as { from?: string } | null)?.from ?? 'nowhere'}</p>
}

function renderPage(from?: string) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: from ? { from } : null }]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Landed />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function logIn(email = 'bison', password = 'Secret1!') {
  if (email) await userEvent.type(screen.getByLabelText('Student email'), email)
  if (password) await userEvent.type(screen.getByLabelText('Password'), password)
  await userEvent.click(screen.getByRole('button', { name: /log in/i }))
}

describe('LoginPage', () => {
  it('asks for both fields without calling the backend', async () => {
    const fetchMock = mockFetch({})
    renderPage()
    await logIn('', '')
    expect(screen.getByText('Enter your student email.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('logs in, saves the session and goes to the dashboard', async () => {
    const answer = deferred<Response>()
    const fetchMock = mockFetch({ [LOGIN]: () => answer.promise })
    renderPage()

    await logIn()

    expect(screen.getByRole('button', { name: /logging in/i })).toBeDisabled()
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({
      email: 'bison@myumanitoba.ca',
      password: 'Secret1!',
    })

    answer.resolve(jsonResponse(200, { access_token: 'abc', user: testUser }))
    expect(await screen.findByText('landed on /dashboard, from nowhere')).toBeInTheDocument()
    expect(getToken()).toBe('abc')
    expect(getUser()).toEqual(testUser)
  })

  it('goes back to the page the visitor wanted', async () => {
    mockFetch({ [LOGIN]: jsonResponse(200, { access_token: 'abc', user: testUser }) })
    renderPage('/rides/r1')
    await logIn()
    expect(await screen.findByText(/^landed on \/rides\/r1/)).toBeInTheDocument()
  })

  it('keeps only the part before the @ of a pasted email', async () => {
    const fetchMock = mockFetch({ [LOGIN]: jsonResponse(200, { access_token: 'abc', user: testUser }) })
    renderPage()
    await userEvent.click(screen.getByLabelText('Student email'))
    await userEvent.paste('bison@myumanitoba.ca')
    expect(screen.getByLabelText('Student email')).toHaveValue('bison')

    await logIn('', 'Secret1!')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string).email).toBe('bison@myumanitoba.ca')
  })

  it('says when the email or password is wrong', async () => {
    mockFetch({ [LOGIN]: jsonResponse(401, { detail: 'Invalid credentials' }) })
    renderPage()
    await logIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.')
    expect(getUser()).toBeNull()
    expect(screen.getByRole('button', { name: /log in/i })).toBeEnabled()
  })

  it('asks an unverified student to verify and offers a new link', async () => {
    const fetchMock = mockFetch({
      [LOGIN]: jsonResponse(403, { detail: 'Email not verified' }),
      'POST /api/auth/resend-verification': jsonResponse(200, {}),
    })
    renderPage()
    await logIn()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Verify your email first: open the link we sent to your student email.')

    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }))
    expect(await screen.findByText('We sent a new link to bison@myumanitoba.ca.')).toBeInTheDocument()
    expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string)).toEqual({ email: 'bison@myumanitoba.ca' })
  })

  it('clears the resend offer on the next attempt', async () => {
    let status = 403
    mockFetch({ [LOGIN]: () => jsonResponse(status, {}) })
    renderPage()
    await logIn()
    expect(await screen.findByRole('button', { name: 'Send a new link' })).toBeInTheDocument()

    status = 401
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByText('Wrong email or password.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send a new link' })).not.toBeInTheDocument()
  })

  it("shows the server's message for other errors", async () => {
    mockFetch({ [LOGIN]: jsonResponse(429, { detail: 'Too many attempts. Wait a minute.' }) })
    renderPage()
    await logIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Wait a minute.')
  })

  it('says when the server cannot be reached', async () => {
    mockFetch({
      [LOGIN]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderPage()
    await logIn()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server. Check your connection and try again.")
  })

  it('keeps where the visitor was going when they switch to sign up', async () => {
    mockFetch({})
    renderPage('/rides/r1')
    await userEvent.click(screen.getByRole('link', { name: 'Create an account' }))
    expect(screen.getByText('landed on /signup, from /rides/r1')).toBeInTheDocument()
  })
})
