import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { deferred, jsonResponse, mockFetch } from '../test/utils'
import VerifyPage from './VerifyPage'

const VERIFY = 'POST /api/auth/verify'
const failedText = 'This link is invalid or has expired. Log in with your email and password to get a new one.'

function renderPage(url = '/verify?token=t0k3n') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <VerifyPage />
    </MemoryRouter>,
  )
}

describe('VerifyPage', () => {
  it('waits for a click before verifying, so link scanners cannot', () => {
    const fetchMock = mockFetch({})
    renderPage()
    expect(screen.getByText('Confirm this is your student email to finish creating your account.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm my email' })).toBeEnabled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('verifies the token from the link', async () => {
    const answer = deferred<Response>()
    const fetchMock = mockFetch({ [VERIFY]: () => answer.promise })
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'Confirm my email' }))

    expect(screen.getByRole('button', { name: 'Confirming…' })).toBeDisabled()
    expect(screen.getByText('Confirming your email…')).toBeInTheDocument()
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ token: 't0k3n' })

    answer.resolve(jsonResponse(200, {}))
    expect(await screen.findByText('Your student email is verified. You can log in now.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
  })

  it('says the link is bad when the token is missing', () => {
    mockFetch({})
    renderPage('/verify')
    expect(screen.getByText(failedText)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to log in' })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says the link is bad when the server rejects the token', async () => {
    mockFetch({ [VERIFY]: jsonResponse(400, { detail: 'Invalid or expired token' }) })
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm my email' }))
    expect(await screen.findByText(failedText)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to log in' })).toBeInTheDocument()
  })

  it('says the link is bad when the server cannot be reached', async () => {
    mockFetch({
      [VERIFY]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm my email' }))
    expect(await screen.findByText(failedText)).toBeInTheDocument()
  })

  it('links to sign up', () => {
    mockFetch({})
    renderPage()
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup')
  })
})
