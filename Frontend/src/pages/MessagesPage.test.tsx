import { act, screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatMessage, MessagePage } from '../lib/chats'
import { deferred, fakeTimersUser, jsonResponse, mockFetch, renderPage, signIn, testUser } from '../test/utils'
import MessagesPage from './MessagesPage'

const CHATS = 'GET /api/chats'
const PAGE = 'GET /api/chats/c1/messages?limit=100'
const SEND = 'POST /api/chats/c1/messages'

const me = { id: testUser.id, username: testUser.username }
const sam = { id: 'u2', username: 'sam' }
const alex = { id: 'u3', username: 'alex' }

// The driver comes first in a group chat's participants.
const groupAsRider: Chat = { id: 'c1', ride_id: 'r1', type: 'group', participants: [sam, me, alex] }
const groupAsDriver: Chat = { id: 'c1', ride_id: 'r1', type: 'group', participants: [me, sam, alex] }
const personal: Chat = { id: 'p1', ride_id: 'r1', type: 'personal', participants: [me, sam] }
const lonely: Chat = { id: 'p2', ride_id: 'r2', type: 'personal', participants: [me] }

function message(id: string, sender: string, content: string, at = '2030-01-01T10:00:00Z'): ChatMessage {
  return { id, chat_id: 'c1', sender_id: sender, content, created_at: at }
}
const page = (messages: ChatMessage[], next_cursor: string | null = null): MessagePage => ({ messages, next_cursor })

let user: UserEvent

function renderMessages(route = '/messages') {
  renderPage(<MessagesPage />, { path: '/messages/:chatId?', route })
}

// Lets the pending requests answer without moving the 1 s poll on.
const settle = () => act(() => vi.advanceTimersByTimeAsync(0))
const poll = () => act(() => vi.advanceTimersByTimeAsync(1_000))
const shown = () =>
  within(screen.getByRole('region', { name: 'Conversation' }))
    .queryAllByText((_, element) => element?.tagName === 'P' && element.className.includes('whitespace-pre-wrap'))
    .map((element) => element.textContent)

async function openChat(chat: Chat = groupAsRider, routes: Parameters<typeof mockFetch>[0] = {}) {
  const fetchMock = mockFetch({ [CHATS]: jsonResponse(200, [chat]), [PAGE]: jsonResponse(200, page([])), ...routes })
  renderMessages(`/messages/${chat.id}`)
  await settle()
  await settle()
  return fetchMock
}

beforeEach(() => {
  user = fakeTimersUser()
  signIn()
})

describe('MessagesPage', () => {
  describe('conversation list', () => {
    it('loads the chats', async () => {
      mockFetch({ [CHATS]: jsonResponse(200, [groupAsRider, personal, lonely]) })
      renderMessages()
      expect(screen.getByRole('status')).toHaveTextContent('Loading conversations…')
      await settle()

      const links = within(screen.getByRole('region', { name: 'Conversations' })).getAllByRole('link')
      expect(links.map((link) => link.getAttribute('href'))).toEqual(['/messages/c1', '/messages/p1', '/messages/p2'])
      expect(within(links[0]).getByText('Ride group')).toBeInTheDocument()
      expect(within(links[1]).getByText('Personal chat')).toBeInTheDocument()
      expect(within(links[1]).getByText('sam')).toBeInTheDocument()
      expect(within(links[2]).getByText('Personal chat')).toBeInTheDocument()
      expect(within(links[2]).getByText('Unknown participant')).toBeInTheDocument()
      expect(screen.getByText('Choose a conversation to view messages.')).toBeInTheDocument()
    })

    it('says when there are no chats', async () => {
      mockFetch({ [CHATS]: jsonResponse(200, []) })
      renderMessages()
      await settle()
      expect(screen.getByText('No chats yet. Open a group chat from one of your rides or accepted seats.')).toBeInTheDocument()
    })

    it('shows an error and loads again on Retry', async () => {
      let status = 500
      mockFetch({ [CHATS]: () => jsonResponse(status, status === 200 ? [personal] : { detail: 'Database down' }) })
      renderMessages()
      await settle()
      expect(screen.getByRole('alert')).toHaveTextContent('Database down')

      status = 200
      await user.click(screen.getByRole('button', { name: 'Retry' }))
      await settle()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Personal chat/ })).toBeInTheDocument()
    })

    it('says when the server cannot be reached', async () => {
      mockFetch({
        [CHATS]: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      renderMessages()
      await settle()
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't reach the server. Please try again.")
    })

    it('loads again on Refresh', async () => {
      const fetchMock = mockFetch({ [CHATS]: jsonResponse(200, [personal]) })
      renderMessages()
      await settle()
      await user.click(screen.getByRole('button', { name: 'Refresh' }))
      await settle()
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('hides chats that are no longer returned after Refresh', async () => {
      let refreshes = 0
      mockFetch({
        [CHATS]: () => jsonResponse(200, refreshes++ === 0 ? [groupAsRider, personal] : [groupAsRider]),
      })
      renderMessages()
      await settle()

      expect(screen.getByRole('link', { name: /Personal chat/ })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Refresh' }))
      await settle()

      expect(screen.getByRole('link', { name: /Ride group/ })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /Personal chat/ })).not.toBeInTheDocument()
    })

    it('hides an open conversation when it is no longer returned after Refresh', async () => {
      let visible = true
      mockFetch({
        [CHATS]: () => jsonResponse(200, visible ? [personal] : []),
        'GET /api/chats/p1/messages?limit=100': jsonResponse(200, page([message('m1', sam.id, 'private message')])),
      })
      renderMessages('/messages/p1')
      await settle()
      await settle()
      expect(screen.getByText('private message')).toBeInTheDocument()

      visible = false
      await user.click(screen.getByRole('button', { name: 'Refresh' }))
      await settle()

      expect(screen.getByRole('alert')).toHaveTextContent('This chat is unavailable or you no longer have access.')
      expect(screen.queryByRole('region', { name: 'Conversation' })).not.toBeInTheDocument()
      expect(screen.queryByText('private message')).not.toBeInTheDocument()
    })

    it('says when the chat in the link is not one of the user\'s', async () => {
      mockFetch({ [CHATS]: jsonResponse(200, [personal]) })
      renderMessages('/messages/nope')
      await settle()
      expect(screen.getByRole('alert')).toHaveTextContent('This chat is unavailable or you no longer have access.')
      expect(screen.getByRole('link', { name: 'Back to conversations' })).toHaveAttribute('href', '/messages')
    })
  })

  describe('a conversation', () => {
    it('warns when a ride has ended and its chat is within 24 hours of expiry', async () => {
      vi.setSystemTime(new Date('2030-01-02T00:00:00Z'))
      const chat: Chat = { ...groupAsRider, departure_time: '2030-01-01T00:00:00Z' }
      await openChat(chat)

      expect(screen.getByText('This ride has ended.')).toBeInTheDocument()
      expect(screen.getByText('This chat will expire within 24 hours.')).toBeInTheDocument()
    })

    it('warns that a ride has ended before the chat enters its expiry window', async () => {
      vi.setSystemTime(new Date('2030-01-01T01:00:00Z'))
      const chat: Chat = { ...groupAsRider, departure_time: '2030-01-01T00:00:00Z' }
      await openChat(chat)

      expect(screen.getByText('This ride has ended.')).toBeInTheDocument()
      expect(screen.queryByText('This chat will expire within 24 hours.')).not.toBeInTheDocument()
    })

    it('shows its messages with who sent them', async () => {
      const messages = deferred<Response>()
      mockFetch({ [CHATS]: jsonResponse(200, [groupAsRider, personal]), [PAGE]: () => messages.promise })
      renderMessages('/messages/c1')
      await settle()
      expect(screen.getByRole('status')).toHaveTextContent('Loading messages…')
      expect(screen.getByLabelText('Message')).toBeDisabled()

      messages.resolve(
        jsonResponse(200, page([message('m2', me.id, 'see you'), message('m1', sam.id, 'hi'), message('m3', 'u9', '?', '2030-01-01T10:05:00Z')])),
      )
      await settle()

      const conversation = screen.getByRole('region', { name: 'Conversation' })
      expect(within(conversation).getByRole('heading', { name: 'Ride group' })).toBeInTheDocument()
      expect(within(conversation).getByRole('link', { name: 'Ride details' })).toHaveAttribute('href', '/rides/r1')
      expect(shown()).toEqual(['hi', 'see you', '?'])
      expect(within(conversation).getByText('sam')).toBeInTheDocument()
      expect(within(conversation).getByText('You')).toBeInTheDocument()
      expect(within(conversation).getByText('User u9')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Ride group/ })).toHaveAttribute('aria-current', 'page')
    })

    it('orders messages in the same millisecond by microseconds, then id', async () => {
      await openChat(groupAsRider, {
        [PAGE]: jsonResponse(
          200,
          page([
            message('b', sam.id, 'third', '2030-01-01T10:00:00.123900Z'),
            message('z', sam.id, 'second', '2030-01-01T10:00:00.123500Z'),
            message('a', sam.id, 'first', '2030-01-01T10:00:00.123500Z'),
            message('y', sam.id, 'zeroth', '2030-01-01T10:00:00Z'),
          ]),
        ),
      })
      expect(shown()).toEqual(['zeroth', 'first', 'second', 'third'])
    })

    it('invites a first message in an empty chat', async () => {
      await openChat(personal, { 'GET /api/chats/p1/messages?limit=100': jsonResponse(200, page([])) })
      expect(screen.getByRole('heading', { name: 'Personal chat' })).toBeInTheDocument()
      expect(screen.getByText('No messages yet. Say hello!')).toBeInTheDocument()
    })

    it('sends a message', async () => {
      const answer = deferred<Response>()
      const fetchMock = await openChat(groupAsRider, { [SEND]: () => answer.promise })
      const send = screen.getByRole('button', { name: 'Send' })
      expect(send).toBeDisabled()

      await user.type(screen.getByLabelText('Message'), '  on my way  ')
      await user.click(send)

      expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled()
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
      expect(JSON.parse(post[1]!.body as string)).toEqual({ content: 'on my way' })

      answer.resolve(jsonResponse(201, message('m9', me.id, 'on my way')))
      await settle()
      expect(shown()).toEqual(['on my way'])
      expect(screen.getByLabelText('Message')).toHaveValue('')
    })

    it('keeps what was typed while a message was sending', async () => {
      const answer = deferred<Response>()
      await openChat(groupAsRider, { [SEND]: () => answer.promise })
      await user.type(screen.getByLabelText('Message'), 'one')
      await user.click(screen.getByRole('button', { name: 'Send' }))
      await user.type(screen.getByLabelText('Message'), ' two')

      answer.resolve(jsonResponse(201, message('m9', me.id, 'one')))
      await settle()
      expect(screen.getByLabelText('Message')).toHaveValue('one two')
    })

    it.each([
      [403, { detail: 'You left this ride.' }, 'You left this ride.', true],
      [404, { detail: 'gone' }, 'This chat no longer exists.', true],
      [422, { detail: 'Too long' }, 'Too long', false],
    ])('explains a %i when sending', async (status, body, text, locked) => {
      await openChat(groupAsRider, { [SEND]: jsonResponse(status, body) })
      await user.type(screen.getByLabelText('Message'), 'hello')
      await user.click(screen.getByRole('button', { name: 'Send' }))
      await settle()

      expect(screen.getByRole('alert')).toHaveTextContent(text)
      if (locked) expect(screen.getByLabelText('Message')).toBeDisabled()
      else expect(screen.getByLabelText('Message')).toBeEnabled()
    })

    it('says when a message could not reach the server', async () => {
      await openChat(groupAsRider, {
        [SEND]: () => {
          throw new TypeError('Failed to fetch')
        },
      })
      await user.type(screen.getByLabelText('Message'), 'hello')
      await user.click(screen.getByRole('button', { name: 'Send' }))
      await settle()
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't reach the server. Please try again.")
    })

    it('loads older messages with the cursor', async () => {
      const older = deferred<Response>()
      const fetchMock = await openChat(groupAsRider, {
        [PAGE]: jsonResponse(200, page([message('m5', sam.id, 'newest', '2030-01-01T10:05:00Z')], 'm5')),
        'GET /api/chats/c1/messages?limit=100&cursor=m5': () => older.promise,
      })

      await user.click(screen.getByRole('button', { name: 'Load older messages' }))
      expect(screen.getByRole('button', { name: 'Loading…' })).toBeDisabled()

      older.resolve(jsonResponse(200, page([message('m1', sam.id, 'oldest')])))
      await settle()

      expect(shown()).toEqual(['oldest', 'newest'])
      expect(screen.queryByRole('button', { name: 'Load older messages' })).not.toBeInTheDocument()
      expect(fetchMock.mock.calls.some(([url]) => url.endsWith('cursor=m5'))).toBe(true)
    })

    it('shows why older messages could not load', async () => {
      await openChat(groupAsRider, {
        [PAGE]: jsonResponse(200, page([message('m5', sam.id, 'newest')], 'm5')),
        'GET /api/chats/c1/messages?limit=100&cursor=m5': jsonResponse(403, { detail: 'No longer on this ride.' }),
      })
      await user.click(screen.getByRole('button', { name: 'Load older messages' }))
      await settle()
      expect(screen.getByRole('alert')).toHaveTextContent('No longer on this ride.')
      expect(screen.queryByRole('button', { name: 'Load older messages' })).not.toBeInTheDocument()
    })

    it('keeps the button when an older page fails for another reason', async () => {
      await openChat(groupAsRider, {
        [PAGE]: jsonResponse(200, page([message('m5', sam.id, 'newest')], 'm5')),
        'GET /api/chats/c1/messages?limit=100&cursor=m5': jsonResponse(500, { detail: 'Try later' }),
      })
      await user.click(screen.getByRole('button', { name: 'Load older messages' }))
      await settle()
      expect(screen.getByRole('alert')).toHaveTextContent('Try later')
      expect(screen.getByRole('button', { name: 'Load older messages' })).toBeEnabled()
    })
  })

  describe('polling', () => {
    it('checks for new messages every second and stops after leaving', async () => {
      let messages = [message('m1', sam.id, 'hi')]
      const fetchMock = await openChat(groupAsRider, { [PAGE]: () => jsonResponse(200, page(messages)) })
      const pageLoads = () => fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/chats/c1/messages')).length
      expect(pageLoads()).toBe(1)

      messages = [message('m2', alex.id, 'hello', '2030-01-01T10:01:00Z'), ...messages]
      await poll()
      expect(pageLoads()).toBe(2)
      expect(shown()).toEqual(['hi', 'hello'])

      await user.click(screen.getByRole('link', { name: 'Ride details' }))
      await act(() => vi.advanceTimersByTimeAsync(5_000))
      expect(pageLoads()).toBe(2)
    })

    it('follows the cursor until it reaches messages it already has', async () => {
      let first = page([message('m1', sam.id, 'one')])
      const fetchMock = await openChat(groupAsRider, {
        [PAGE]: () => jsonResponse(200, first),
        'GET /api/chats/c1/messages?limit=100&cursor=m4': jsonResponse(
          200,
          page([message('m3', alex.id, 'three', '2030-01-01T10:03:00Z'), message('m1', sam.id, 'one')], 'm1'),
        ),
      })

      first = page([message('m4', alex.id, 'four', '2030-01-01T10:04:00Z')], 'm4')
      await poll()

      expect(shown()).toEqual(['one', 'three', 'four'])
      expect(fetchMock.mock.calls.filter(([url]) => url.includes('cursor=')).length).toBe(1)
    })

    it('skips a check while the last one is still running', async () => {
      const slow = deferred<Response>()
      let calls = 0
      const fetchMock = await openChat(groupAsRider, {
        [PAGE]: () => (++calls === 2 ? slow.promise : jsonResponse(200, page([]))),
      })
      const pageLoads = () => fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/chats/c1/messages')).length

      await poll()
      await poll()
      expect(pageLoads()).toBe(2)

      slow.resolve(jsonResponse(200, page([])))
      await poll()
      expect(pageLoads()).toBe(3)
    })

    it('skips checks while the tab is hidden and catches up when it shows', async () => {
      const fetchMock = await openChat()
      const pageLoads = () => fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/chats/c1/messages')).length

      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      await poll()
      document.dispatchEvent(new Event('visibilitychange'))
      expect(pageLoads()).toBe(1)

      Object.defineProperty(document, 'hidden', { value: false, configurable: true })
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(pageLoads()).toBe(2)
      delete (document as { hidden?: boolean }).hidden
    })

    it('shows a failed check, then clears it once a check works', async () => {
      let status = 200
      await openChat(groupAsRider, {
        [PAGE]: () => (status === 200 ? jsonResponse(200, page([message('m1', sam.id, 'hi')])) : jsonResponse(500, { detail: 'Hiccup' })),
      })
      status = 500
      await poll()
      expect(screen.getByRole('alert')).toHaveTextContent('Hiccup')
      expect(shown()).toEqual(['hi'])
      expect(screen.queryByRole('button', { name: 'Retry loading' })).not.toBeInTheDocument()

      status = 200
      await poll()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('offers to retry when the first load fails', async () => {
      let status = 500
      await openChat(groupAsRider, {
        [PAGE]: () => (status === 200 ? jsonResponse(200, page([message('m1', sam.id, 'hi')])) : jsonResponse(500, { detail: 'Hiccup' })),
      })
      expect(screen.getByRole('alert')).toHaveTextContent('Hiccup')
      expect(screen.queryByText('No messages yet. Say hello!')).not.toBeInTheDocument()

      status = 200
      await user.click(screen.getByRole('button', { name: 'Retry loading' }))
      await settle()
      expect(shown()).toEqual(['hi'])
    })

    it('locks the chat when access is gone', async () => {
      await openChat(groupAsDriver, { [PAGE]: jsonResponse(404, {}) })
      expect(screen.getByRole('alert')).toHaveTextContent('This chat no longer exists.')
      expect(screen.getByLabelText('Message')).toBeDisabled()
      expect(screen.getByRole('button', { name: 'sam' })).toBeDisabled()
    })
  })

  describe('private messages from a group chat', () => {
    it('lets the driver message each rider', async () => {
      const answer = deferred<Response>()
      const fetchMock = await openChat(groupAsDriver, { 'POST /api/rides/r1/chats/personal': () => answer.promise })
      expect(screen.getByText('Message a rider privately')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Message driver privately' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'alex' }))
      expect(screen.getByRole('button', { name: 'Opening…' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'sam' })).toBeDisabled()
      const post = fetchMock.mock.calls.find(([url]) => url.endsWith('/chats/personal'))!
      expect(JSON.parse(post[1]!.body as string)).toEqual({ rider_id: 'u3' })

      answer.resolve(jsonResponse(201, { ...personal, id: 'p 9' }))
      await settle()
      expect(fetchMock.mock.calls.filter(([url]) => url === '/api/chats').length).toBe(2)
    })

    it('lets a rider message the driver', async () => {
      const fetchMock = await openChat(groupAsRider, {
        'POST /api/rides/r1/chats/personal': jsonResponse(403, { detail: 'Only accepted riders can message the driver.' }),
      })
      expect(screen.queryByText('Message a rider privately')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Message driver privately' }))
      await settle()

      const post = fetchMock.mock.calls.find(([url]) => url.endsWith('/chats/personal'))!
      expect(JSON.parse(post[1]!.body as string)).toEqual({ rider_id: me.id })
      expect(screen.getByRole('alert')).toHaveTextContent('Only accepted riders can message the driver.')
      expect(screen.getByRole('button', { name: 'Message driver privately' })).toBeEnabled()
    })

    it('shows neither option in a personal chat', async () => {
      await openChat(personal, { 'GET /api/chats/p1/messages?limit=100': jsonResponse(200, page([])) })
      expect(screen.queryByText('Message a rider privately')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Message driver privately' })).not.toBeInTheDocument()
    })
  })
})
