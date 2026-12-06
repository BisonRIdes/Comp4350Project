import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { DashboardNavbar } from '../components/DashboardNavbar'
import { TextField } from '../components/TextField'
import { readError } from '../lib/api'
import {
  getUser,
  logout,
  minPasswordLength,
  passwordProblem,
  saveUser,
  usernameLength,
  type CurrentUser,
} from '../lib/auth'
import { updateProfile, type ProfileChanges } from '../lib/users'
import { errorNotice, headingClass, primaryButton, secondaryButton } from '../styles'

type Errors = { username?: string; currentPassword?: string; newPassword?: string }
import { RatingSummary } from '../components/RatingSummary'
import { getUser, logout } from '../lib/auth'
import { headingClass, secondaryButton } from '../styles'

export default function ProfilePage() {
  const navigate = useNavigate()
  // RequireAuth only renders this page for a signed-in user.
  const [user, setUser] = useState(() => getUser() as CurrentUser)
  const [username, setUsername] = useState(user.username)
  const [isDriver, setIsDriver] = useState(user.is_driver)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [notice, setNotice] = useState('')
  const [saved, setSaved] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  function signOut() {
    logout()
    navigate('/login')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(false)
    setNotice('')

    // Only send what changed, so an untouched field can't clash with anything.
    const trimmedUsername = username.trim()
    const changes: ProfileChanges = {}
    if (trimmedUsername !== user.username) changes.username = trimmedUsername
    if (isDriver !== user.is_driver) changes.is_driver = isDriver
    if (newPassword) {
      changes.current_password = currentPassword
      changes.new_password = newPassword
    }

    const nextErrors: Errors = {}
    if (trimmedUsername.length < usernameLength.min || trimmedUsername.length > usernameLength.max) {
      nextErrors.username = `Use ${usernameLength.min} to ${usernameLength.max} characters.`
    }
    if (newPassword) {
      const problem = passwordProblem(newPassword)
      if (problem) nextErrors.newPassword = problem
      if (!currentPassword) nextErrors.currentPassword = 'Enter your current password to change it.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    if (Object.keys(changes).length === 0) {
      setNotice('Nothing to save. Change a field first.')
      return
    }

    setSubmitting(true)
    try {
      const response = await updateProfile(changes)
      if (response.status === 409) {
        setErrors({ username: 'That username is taken. Try another one.' })
        return
      }
      if (response.status === 403) {
        setErrors({ currentPassword: "That's not your current password." })
        return
      }
      if (!response.ok) {
        setNotice(await readError(response))
        return
      }
      const updated: CurrentUser = await response.json()
      // Save it so the navbar and every other page show the new details right away.
      saveUser(updated)
      setUser(updated)
      setUsername(updated.username)
      setIsDriver(updated.is_driver)
      setCurrentPassword('')
      setNewPassword('')
      setSaved(true)
    } catch {
      setNotice("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-svh bg-white text-ink">
      <DashboardNavbar />

      <main className="mx-auto max-w-2xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
        <h1 className={`text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.05] ${headingClass}`}>
          Your <em className="text-subtle">profile.</em>
        </h1>
        <p className="mt-3 text-lg text-subtle">Update your username, whether you drive, or your password.</p>

        <form onSubmit={handleSubmit} noValidate className="mt-10 space-y-8">
          <section className="space-y-5 rounded-3xl p-6 ring-1 ring-black/10">
            <h2 className="text-lg font-semibold">Account</h2>
            <TextField
              label="Username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              hint={`${usernameLength.min} to ${usernameLength.max} characters.`}
              error={errors.username}
            />
            <div>
              <p className="mb-2 text-sm font-medium text-ink">Email</p>
              <p className="font-medium">{user.email}</p>
              <p className="mt-1 text-[13px] text-subtle">Your student email can't be changed.</p>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-4 has-[:focus-visible]:rounded-xl has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink">
              <span>
                <span className="block text-sm font-medium text-ink">I drive</span>
                <span className="block text-[13px] text-subtle">
                  Drivers can post rides. You can request rides either way.
                </span>
              </span>
              <input
                type="checkbox"
                name="is_driver"
                checked={isDriver}
                onChange={(event) => setIsDriver(event.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`relative h-7 w-12 shrink-0 rounded-full transition duration-300 ease-smooth ${
                  isDriver ? 'bg-ink' : 'bg-black/15'
                }`}
              >
                <span
                  className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ease-smooth ${
                    isDriver ? 'translate-x-5' : ''
                  }`}
                />
              </span>
            </label>
          </section>

          <section className="space-y-5 rounded-3xl p-6 ring-1 ring-black/10">
            <div>
              <h2 className="text-lg font-semibold">Change password</h2>
              <p className="mt-1 text-[13px] text-subtle">Leave these empty to keep your current password.</p>
            </div>
            <TextField
              label="Current password"
              type="password"
              name="current-password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              error={errors.currentPassword}
            />
            <TextField
              label="New password"
              type="password"
              name="new-password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              hint={`At least ${minPasswordLength} characters, with an uppercase letter, a lowercase letter, a number and a symbol.`}
              error={errors.newPassword}
            />
          </section>

          <div className="space-y-4">
            <button type="submit" disabled={submitting} className={`${primaryButton} w-full disabled:opacity-60`}>
              {submitting ? 'Saving…' : 'Save changes'}
            </button>
            {saved && (
              <p role="status" className="text-center text-sm font-medium text-ink">
                Your profile is saved.
              </p>
            )}
            {notice && (
              <p role="alert" className={errorNotice}>
                {notice}
              </p>
            )}
          </div>
        </form>

        {user && <RatingSummary userId={user.id} className="mt-12" />}

        <button type="button" onClick={signOut} className={`${secondaryButton} mt-8`}>
          Sign out
        </button>
      </main>
    </div>
  )
}
