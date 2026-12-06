import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { describe, expect, it } from 'vitest'
import { deferred, jsonResponse, mockFetch } from '../test/utils'
import { GroupChatButton } from './GroupChatButton'

const ROUTE = 'POST /api/rides/r1/chats/group'

function ChatStub() {
  return <p>chat {useParams().chatId}</p>
}

function renderButton() {
  render(
    <MemoryRouter initialEntries={['/rides/r1']}>
      <Routes>
        <Route path="/rides/r1" element={<GroupChatButton rideId="r1" />} />
        <Route path="/messages/:chatId" element={<ChatStub />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('GroupChatButton', () => {
  it('opens the group chat', async () => {
    const answer = deferred<Response>()
    mockFetch({ [ROUTE]: () => answer.promise })
    renderButton()

    await userEvent.click(screen.getByRole('button', { name: 'Open ride group chat' }))
    expect(screen.getByRole('button', { name: 'Opening chat…' })).toBeDisabled()

    answer.resolve(jsonResponse(201, { id: 'group chat', ride_id: 'r1', type: 'group', participants: [] }))
    expect(await screen.findByText('chat group chat')).toBeInTheDocument()
  })

  it('shows the server message and lets the user try again', async () => {
    mockFetch({ [ROUTE]: jsonResponse(403, { detail: 'Only people on this ride can open its chat.' }) })
    renderButton()

    await userEvent.click(screen.getByRole('button', { name: 'Open ride group chat' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Only people on this ride can open its chat.')
    expect(screen.getByRole('button', { name: 'Open ride group chat' })).toBeEnabled()
  })

  it('says when the server cannot be reached', async () => {
    mockFetch({
      [ROUTE]: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderButton()

    await userEvent.click(screen.getByRole('button', { name: 'Open ride group chat' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server. Please try again.")
  })
})
