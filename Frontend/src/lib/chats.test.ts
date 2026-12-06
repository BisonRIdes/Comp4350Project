import { describe, expect, it } from 'vitest'
import { expectApiError, jsonResponse, mockFetch } from '../test/utils'
import { createGroupChat, createPersonalChat, fetchChats, fetchMessages, sendMessage } from './chats'

const chat = { id: 'c1', ride_id: 'r1', type: 'personal', participants: [{ id: 'u1', username: 'bison' }] }
const message = { id: 'm1', chat_id: 'c1', sender_id: 'u1', content: 'hi', created_at: '2026-11-10T08:00:00Z' }

describe('fetchChats', () => {
  it("returns the user's chats", async () => {
    mockFetch({ 'GET /api/chats': jsonResponse(200, [chat]) })
    expect(await fetchChats()).toEqual([chat])
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/chats': jsonResponse(500, { detail: 'Database down' }) })
    await expectApiError(fetchChats(), 500, 'Database down')
  })
})

describe('createGroupChat', () => {
  it('creates the chat for the ride', async () => {
    const fetchMock = mockFetch({ 'POST /api/rides/r%201/chats/group': jsonResponse(201, chat) })
    expect(await createGroupChat('r 1')).toEqual(chat)
    expect(fetchMock.mock.calls[0][1]!.body).toBeUndefined()
  })

  it('throws the server message', async () => {
    mockFetch({ 'POST /api/rides/r1/chats/group': jsonResponse(403, { detail: 'Only the driver' }) })
    await expectApiError(createGroupChat('r1'), 403, 'Only the driver')
  })
})

describe('createPersonalChat', () => {
  it('sends the rider when the driver starts the chat', async () => {
    const fetchMock = mockFetch({ 'POST /api/rides/r1/chats/personal': jsonResponse(201, chat) })
    expect(await createPersonalChat('r1', 'u2')).toEqual(chat)
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ rider_id: 'u2' })
  })

  it('sends an empty body when a rider starts the chat', async () => {
    const fetchMock = mockFetch({ 'POST /api/rides/r1/chats/personal': jsonResponse(201, chat) })
    await createPersonalChat('r1')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({})
  })

  it('throws the server message', async () => {
    mockFetch({ 'POST /api/rides/r1/chats/personal': jsonResponse(404, { detail: 'Ride not found' }) })
    await expectApiError(createPersonalChat('r1'), 404, 'Ride not found')
  })
})

describe('fetchMessages', () => {
  it('asks for the first 100 messages', async () => {
    const page = { messages: [message], next_cursor: 'm0' }
    const fetchMock = mockFetch({ 'GET /api/chats/c1/messages?limit=100': jsonResponse(200, page) })
    expect(await fetchMessages('c1')).toEqual(page)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('passes the cursor for older messages', async () => {
    const fetchMock = mockFetch({
      'GET /api/chats/c1/messages?limit=100&cursor=m0': jsonResponse(200, { messages: [], next_cursor: null }),
    })
    await fetchMessages('c1', 'm0')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws the server message', async () => {
    mockFetch({ 'GET /api/chats/c1/messages': jsonResponse(403, { detail: 'Not in this chat' }) })
    await expectApiError(fetchMessages('c1'), 403, 'Not in this chat')
  })
})

describe('sendMessage', () => {
  it('sends the text and returns the saved message', async () => {
    const fetchMock = mockFetch({ 'POST /api/chats/c1/messages': jsonResponse(201, message) })
    expect(await sendMessage('c1', 'hi')).toEqual(message)
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ content: 'hi' })
  })

  it('throws the server message', async () => {
    mockFetch({ 'POST /api/chats/c1/messages': jsonResponse(422, { detail: [{ loc: ['body', 'content'], msg: 'too long' }] }) })
    await expectApiError(sendMessage('c1', 'hi'), 422, 'content: too long')
  })
})
