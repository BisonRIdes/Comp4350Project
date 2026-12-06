import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { deferred, jsonResponse, mockFetch } from '../test/utils'
import { ResendVerification } from './ResendVerification'

const ROUTE = 'POST /api/auth/resend-verification'

describe('ResendVerification', () => {
  it('sends the email and confirms', async () => {
    const answer = deferred<Response>()
    const fetchMock = mockFetch({ [ROUTE]: () => answer.promise })
    render(<ResendVerification email="bison@myumanitoba.ca" />)

    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }))

    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled()
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ email: 'bison@myumanitoba.ca' })

    answer.resolve(jsonResponse(200, {}))
    expect(await screen.findByText('We sent a new link to bison@myumanitoba.ca.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('offers to try again when the server refuses', async () => {
    mockFetch({ [ROUTE]: jsonResponse(429, { detail: 'Too many requests' }) })
    render(<ResendVerification email="bison@myumanitoba.ca" />)

    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }))

    expect(await screen.findByRole('button', { name: "Couldn't send it. Try again" })).toBeEnabled()
  })

  it('offers to try again when the server cannot be reached', async () => {
    mockFetch({
      [ROUTE]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    render(<ResendVerification email="bison@myumanitoba.ca" />)

    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }))

    expect(await screen.findByRole('button', { name: "Couldn't send it. Try again" })).toBeEnabled()
  })
})
