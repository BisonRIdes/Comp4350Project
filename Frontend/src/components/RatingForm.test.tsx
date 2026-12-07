import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Rating } from '../lib/ratings'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { RatingForm } from './RatingForm'

const PUT = 'PUT /api/rides/r1/ratings/u2'

const saved: Rating = {
  id: 'g1',
  ride_id: 'r1',
  rater_id: 'u1',
  ratee_id: 'u2',
  ratee_role: 'driver',
  stars: 4,
  comment: 'Smooth ride',
  created_at: '2026-11-10T09:00:00Z',
  updated_at: '2026-11-10T09:00:00Z',
}

function renderForm(props: Partial<Parameters<typeof RatingForm>[0]> = {}) {
  const onSaved = vi.fn()
  render(<RatingForm rideId="r1" userId="u2" username="sam" onSaved={onSaved} {...props} />)
  return onSaved
}

const saveButton = () => screen.getByRole('button', { name: 'Save rating' })
const comment = () => screen.getByRole('textbox', { name: /Comment/ })
const sentBody = (fetchMock: ReturnType<typeof mockFetch>) => JSON.parse(fetchMock.mock.calls[0][1]!.body as string)

beforeEach(() => {
  failOnConsoleError()
})

describe('RatingForm', () => {
  it('needs stars before it can save', async () => {
    renderForm()
    expect(screen.getByRole('group', { name: 'Your rating of sam' })).toBeInTheDocument()
    expect(screen.getByText('Pick 1 to 5 stars to save.')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    expect(screen.queryByText('Pick 1 to 5 stars to save.')).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('does nothing when submitted without stars', async () => {
    const fetchMock = mockFetch({})
    renderForm()
    await userEvent.type(comment(), 'Nice{Enter}')
    // A textarea takes Enter as a new line; submit the form the way a script or old browser could.
    saveButton().closest('form')!.requestSubmit()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('saves the stars and comment, showing that it is busy', async () => {
    const answer = deferred<Response>()
    const fetchMock = mockFetch({ [PUT]: () => answer.promise })
    const onSaved = renderForm()

    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    await userEvent.type(comment(), 'Smooth ride')
    expect(screen.getByText('11/500')).toBeInTheDocument()
    await userEvent.click(saveButton())

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(comment()).toBeDisabled()
    expect(screen.getByRole('group')).toBeDisabled()
    expect(sentBody(fetchMock)).toEqual({ stars: 4, comment: 'Smooth ride' })

    answer.resolve(jsonResponse(201, saved))
    expect(await screen.findByRole('button', { name: 'Save rating' })).toBeEnabled()
    expect(onSaved).toHaveBeenCalledWith(saved)
  })

  it('fills in a rating already given and saves the changes', async () => {
    const fetchMock = mockFetch({ [PUT]: jsonResponse(200, { ...saved, stars: 2, comment: null }) })
    const onSaved = renderForm({ initial: saved })

    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked()
    expect(comment()).toHaveValue('Smooth ride')

    await userEvent.click(screen.getByRole('radio', { name: '2 stars' }))
    await userEvent.clear(comment())
    await userEvent.click(saveButton())

    expect(sentBody(fetchMock)).toEqual({ stars: 2, comment: null })
    expect(onSaved).toHaveBeenCalledWith({ ...saved, stars: 2, comment: null })
  })

  it('starts with an empty comment when the rating had none', () => {
    renderForm({ initial: { ...saved, comment: null } })
    expect(comment()).toHaveValue('')
  })

  it('warns when the comment reaches the limit', async () => {
    renderForm()
    await userEvent.click(comment())
    await userEvent.paste('x'.repeat(500))
    expect(screen.getByText('500/500')).toHaveClass('text-danger')
  })

  it.each([
    [400, "You can't rate yourself."],
    [403, 'You can only rate people on your ride.'],
    [404, 'This ride no longer exists.'],
    [409, 'This rating was just saved somewhere else. Try again.'],
    [422, 'Pick 1 to 5 stars and keep the comment under 500 characters.'],
    [500, 'Something went wrong. Try again.'],
  ])('explains a %i from the server', async (status, message) => {
    mockFetch({ [PUT]: jsonResponse(status, {}) })
    const onSaved = renderForm({ initial: saved })
    await userEvent.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(saveButton()).toBeEnabled()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('shows the fallback message when the server cannot be reached, and clears it on retry', async () => {
    let fail = true
    mockFetch({
      [PUT]: () => {
        if (fail) throw new TypeError('Failed to fetch')
        return jsonResponse(200, saved)
      },
    })
    renderForm({ initial: saved })
    await userEvent.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')

    fail = false
    await userEvent.click(saveButton())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('cancels', async () => {
    const onCancel = vi.fn()
    renderForm({ onCancel })
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
