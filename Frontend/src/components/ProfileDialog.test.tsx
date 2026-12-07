import { render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { UserRating } from '../lib/ratings'
import { failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { ProfileName } from './ProfileDialog'

const summary: UserRating = {
  user_id: 'u2',
  as_driver: { average: 4.5, count: 2 },
  as_rider: { average: null, count: 0 },
  recent_comments: [{ stars: 5, comment: 'Always on time', role: 'driver', updated_at: '2026-11-28T12:00:00' }],
}

// jsdom's <dialog> can't open as a modal, so give it the two methods the dialog uses.
const realShowModal = HTMLDialogElement.prototype.showModal
const realClose = HTMLDialogElement.prototype.close
beforeEach(() => {
  failOnConsoleError()
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    // Like a browser: opening an open dialog throws.
    if (this.hasAttribute('open')) throw new DOMException('Already open', 'InvalidStateError')
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => {
  HTMLDialogElement.prototype.showModal = realShowModal
  HTMLDialogElement.prototype.close = realClose
})

async function openProfile(role?: 'driver') {
  // StrictMode runs the open effect twice, as in development.
  render(
    <StrictMode>
      <p>
        Driven by <ProfileName userId="u2" username="sam" role={role} />
      </p>
    </StrictMode>,
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'sam' }))
  return screen.getByRole('dialog', { name: 'sam' })
}

describe('ProfileName', () => {
  it('opens a card with the person’s ratings', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, summary) })
    const dialog = await openProfile()

    expect(dialog).toHaveAttribute('open')
    expect(screen.getByText('S')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Ratings' })).toBeInTheDocument()
    expect(await screen.findByText('“Always on time”')).toBeInTheDocument()
  })

  it('shows the comments for the role the name was shown in', async () => {
    mockFetch({ 'GET /api/users/u2/rating?role=driver': jsonResponse(200, summary) })
    await openProfile('driver')
    expect(await screen.findByRole('heading', { level: 3, name: 'Recent comments as a driver' })).toBeInTheDocument()
  })

  it('closes with the close button', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, summary) })
    await openProfile()
    await screen.findByText('“Always on time”')

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes on a click on the backdrop but not on the card', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(200, summary) })
    const dialog = await openProfile()
    await screen.findByText('“Always on time”')

    await userEvent.click(screen.getByRole('heading', { level: 2, name: 'Ratings' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await userEvent.click(dialog)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows an error when the ratings cannot be loaded', async () => {
    mockFetch({ 'GET /api/users/u2/rating': jsonResponse(500, {}) })
    await openProfile()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load ratings. Try again later.")
  })
})
