import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getUser } from '../lib/auth'
import { deferred, jsonResponse, mockFetch, renderPage, signIn, testUser } from '../test/utils'
import ProfilePage from './ProfilePage'

// Ratings are fetched and tested in RatingSummary's own tests; this page only places it.
vi.mock('../components/RatingSummary', () => ({ RatingSummary: () => <p>Ratings for you</p> }))

const PATCH = 'PATCH /api/users/me'
const STRONG = 'NewPass1!'

const renderProfile = () => renderPage(<ProfilePage />, { path: '/profile' })
const usernameInput = () => screen.getByLabelText('Username')
const driverToggle = () => screen.getByRole('checkbox')
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
const patchBody = (fetchMock: ReturnType<typeof mockFetch>) =>
  JSON.parse(fetchMock.mock.calls[0][1]!.body as string)

async function rename(name: string) {
  await userEvent.clear(usernameInput())
  await userEvent.type(usernameInput(), name)
}

async function changePassword(current: string, next: string) {
  if (current) await userEvent.type(screen.getByLabelText('Current password'), current)
  await userEvent.type(screen.getByLabelText('New password'), next)
}

beforeEach(() => {
  signIn()
})

describe('ProfilePage', () => {
  describe('showing the account', () => {
    it("fills the form with the signed-in rider's details", () => {
      renderProfile()
      expect(screen.getByRole('heading', { level: 1, name: 'Your profile.' })).toBeInTheDocument()
      expect(usernameInput()).toHaveValue('bison')
      expect(screen.getByText('bison@myumanitoba.ca')).toBeInTheDocument()
      expect(driverToggle()).not.toBeChecked()
      expect(screen.getByLabelText('Current password')).toHaveValue('')
      expect(screen.getByLabelText('New password')).toHaveValue('')
    })

    it('shows a driver with the toggle on', () => {
      signIn({ ...testUser, is_driver: true })
      renderProfile()
      expect(driverToggle()).toBeChecked()
    })
  })

  describe('checking before sending', () => {
    it('says there is nothing to save when no field changed', async () => {
      const fetchMock = mockFetch({})
      renderProfile()
      await save()
      expect(screen.getByRole('alert')).toHaveTextContent('Nothing to save. Change a field first.')
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('rejects a username that is too short', async () => {
      const fetchMock = mockFetch({})
      renderProfile()
      await rename('ab')
      await save()
      expect(screen.getByText('Use 3 to 36 characters.')).toBeInTheDocument()
      expect(usernameInput()).toHaveAttribute('aria-invalid', 'true')
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('rejects a username that is too long', async () => {
      mockFetch({})
      renderProfile()
      await rename('a'.repeat(37))
      await save()
      expect(screen.getByText('Use 3 to 36 characters.')).toBeInTheDocument()
    })

    it('rejects a weak new password', async () => {
      const fetchMock = mockFetch({})
      renderProfile()
      await changePassword('OldPass1!', 'weak')
      await save()
      expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('asks for the current password before changing it', async () => {
      const fetchMock = mockFetch({})
      renderProfile()
      await changePassword('', STRONG)
      await save()
      expect(screen.getByText('Enter your current password to change it.')).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('ignores a current password typed without a new one', async () => {
      const fetchMock = mockFetch({})
      renderProfile()
      await userEvent.type(screen.getByLabelText('Current password'), 'OldPass1!')
      await save()
      expect(screen.getByRole('alert')).toHaveTextContent('Nothing to save')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('saving', () => {
    it('sends only the new username, trimmed', async () => {
      const fetchMock = mockFetch({ [PATCH]: jsonResponse(200, { ...testUser, username: 'bucky' }) })
      renderProfile()
      await rename('  bucky  ')
      await save()
      expect(await screen.findByRole('status')).toHaveTextContent('Your profile is saved.')
      expect(patchBody(fetchMock)).toEqual({ username: 'bucky' })
    })

    it('sends only the driver change', async () => {
      const fetchMock = mockFetch({ [PATCH]: jsonResponse(200, { ...testUser, is_driver: true }) })
      renderProfile()
      await userEvent.click(driverToggle())
      await save()
      await screen.findByRole('status')
      expect(patchBody(fetchMock)).toEqual({ is_driver: true })
      expect(driverToggle()).toBeChecked()
    })

    it('sends the current and new password, then clears both fields', async () => {
      const fetchMock = mockFetch({ [PATCH]: jsonResponse(200, testUser) })
      renderProfile()
      await changePassword('OldPass1!', STRONG)
      await save()
      await screen.findByRole('status')
      expect(patchBody(fetchMock)).toEqual({ current_password: 'OldPass1!', new_password: STRONG })
      expect(screen.getByLabelText('Current password')).toHaveValue('')
      expect(screen.getByLabelText('New password')).toHaveValue('')
    })

    it('keeps the saved user in sync so other pages see the change', async () => {
      const updated = { ...testUser, username: 'bucky', is_driver: true }
      mockFetch({ [PATCH]: jsonResponse(200, updated) })
      renderProfile()
      await rename('bucky')
      await userEvent.click(driverToggle())
      await save()
      await screen.findByRole('status')
      expect(getUser()).toEqual(updated)
      expect(usernameInput()).toHaveValue('bucky')
    })

    it('treats the saved values as the new starting point', async () => {
      const fetchMock = mockFetch({ [PATCH]: jsonResponse(200, { ...testUser, username: 'bucky' }) })
      renderProfile()
      await rename('bucky')
      await save()
      await screen.findByRole('status')
      await save()
      expect(screen.getByRole('alert')).toHaveTextContent('Nothing to save')
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('disables the button while saving', async () => {
      const answer = deferred<Response>()
      mockFetch({ [PATCH]: () => answer.promise })
      renderProfile()
      await rename('bucky')
      await save()
      expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()

      answer.resolve(jsonResponse(200, { ...testUser, username: 'bucky' }))
      expect(await screen.findByRole('button', { name: 'Save changes' })).toBeEnabled()
    })
  })

  describe('when the server says no', () => {
    it('says a taken username is taken', async () => {
      mockFetch({ [PATCH]: jsonResponse(409, { detail: 'Username taken' }) })
      renderProfile()
      await rename('taken')
      await save()
      expect(await screen.findByText('That username is taken. Try another one.')).toBeInTheDocument()
      expect(getUser()).toEqual(testUser)
    })

    it('says a wrong current password is wrong', async () => {
      mockFetch({ [PATCH]: jsonResponse(403, { detail: 'Wrong password' }) })
      renderProfile()
      await changePassword('Wrong1!x', STRONG)
      await save()
      expect(await screen.findByText("That's not your current password.")).toBeInTheDocument()
    })

    it("shows any other error's message", async () => {
      mockFetch({ [PATCH]: jsonResponse(500, { detail: 'Database down' }) })
      renderProfile()
      await rename('bucky')
      await save()
      expect(await screen.findByRole('alert')).toHaveTextContent('Database down')
      expect(getUser()).toEqual(testUser)
    })

    it('says when the server cannot be reached', async () => {
      mockFetch({
        [PATCH]: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      renderProfile()
      await rename('bucky')
      await save()
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server")
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
    })
  })

  it('signs out and goes to the login page', async () => {
    renderProfile()
    // The navbar's menu has its own Sign out; this is the one on the page.
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(getUser()).toBeNull()
    expect(screen.getByText('Now at /login')).toBeInTheDocument()
  })
})
