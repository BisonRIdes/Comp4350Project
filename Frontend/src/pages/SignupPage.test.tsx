import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import SignupPage from './SignupPage'

function renderPage() {
  render(
    <MemoryRouter>
      <SignupPage />
    </MemoryRouter>,
  )
}

async function fillForm({ username = 'bison', email = 'bison', password = 'Secret1!' } = {}) {
  if (username) await userEvent.type(screen.getByLabelText('Username'), username)
  if (email) await userEvent.type(screen.getByLabelText('Email'), email)
  if (password) await userEvent.type(screen.getByLabelText('Password'), password)
  await userEvent.click(screen.getByRole('button', { name: /create account/i }))
}

describe('SignupPage', () => {
  it('shows errors for an empty form and does not call the backend', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    await fillForm({ username: '', email: '', password: '' })

    expect(screen.getByText('Use 3 to 36 characters.')).toBeInTheDocument()
    expect(screen.getByText('Enter the part of your student email before the @.')).toBeInTheDocument()
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lists what a weak password is missing', async () => {
    vi.stubGlobal('fetch', vi.fn())
    renderPage()
    await fillForm({ password: 'password' })
    expect(screen.getByText('Add an uppercase letter, a number, a symbol.')).toBeInTheDocument()
  })

  it('requires at least one role', async () => {
    vi.stubGlobal('fetch', vi.fn())
    renderPage()
    await userEvent.click(screen.getByLabelText(/I need rides/))
    await fillForm()
    expect(screen.getByText('Choose at least one option.')).toBeInTheDocument()
  })

  it('creates the account and asks the student to check their email', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    await userEvent.click(screen.getByLabelText(/I drive/))
    await fillForm()

    expect(await screen.findByText('Check your email')).toBeInTheDocument()
    expect(screen.getByText('bison@myumanitoba.ca')).toBeInTheDocument()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/users')
    expect(JSON.parse(init.body)).toEqual({
      username: 'bison',
      email: 'bison@myumanitoba.ca',
      password: 'Secret1!',
      is_driver: true,
    })
  })

  it('shows a message when the account already exists', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 409 })))
    renderPage()
    await fillForm()
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with that username or email already exists.')
  })

  it('shows a message when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    renderPage()
    await fillForm()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server.")
  })

  it("shows the server's message for other errors", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: [{ loc: ['body', 'username'], msg: 'is taken' }] }), { status: 422 }),
      ),
    )
    renderPage()
    await fillForm()
    expect(await screen.findByRole('alert')).toHaveTextContent('username: is taken')
  })

  it('trims the username and disables the button while sending', async () => {
    let answer!: (response: Response) => void
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    await fillForm({ username: '  bison  ' })

    expect(screen.getByRole('button', { name: /creating account/i })).toBeDisabled()
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).username).toBe('bison')
    answer(new Response('{}', { status: 201 }))
    expect(await screen.findByText('Check your email')).toBeInTheDocument()
  })
})
