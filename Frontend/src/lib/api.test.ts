import { describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch, readError, throwIfNotOk } from './api'
import { getToken, saveSession } from './auth'

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockFetch(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const user = { id: 'u1', username: 'bison', email: 'bison@myumanitoba.ca', is_driver: false }

describe('apiFetch', () => {
  it('calls the backend through /api', async () => {
    const fetchMock = mockFetch(jsonResponse(200, {}))
    await apiFetch('/rides')
    expect(fetchMock).toHaveBeenCalledWith('/api/rides', expect.anything())
  })

  it('sends JSON content type when there is a body', async () => {
    const fetchMock = mockFetch(jsonResponse(200, {}))
    await apiFetch('/rides', { method: 'POST', body: '{}' })
    const headers: Headers = fetchMock.mock.calls[0][1].headers
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('does not override a content type that was already set', async () => {
    const fetchMock = mockFetch(jsonResponse(200, {}))
    await apiFetch('/upload', { method: 'POST', body: 'x', headers: { 'Content-Type': 'text/plain' } })
    const headers: Headers = fetchMock.mock.calls[0][1].headers
    expect(headers.get('Content-Type')).toBe('text/plain')
  })

  it('adds the login token when signed in', async () => {
    saveSession('abc', user)
    const fetchMock = mockFetch(jsonResponse(200, {}))
    await apiFetch('/rides')
    const headers: Headers = fetchMock.mock.calls[0][1].headers
    expect(headers.get('Authorization')).toBe('Bearer abc')
  })

  it('sends no Authorization header when signed out', async () => {
    const fetchMock = mockFetch(jsonResponse(200, {}))
    await apiFetch('/rides')
    const headers: Headers = fetchMock.mock.calls[0][1].headers
    expect(headers.has('Authorization')).toBe(false)
  })

  it('logs out and goes to /login on a 401 with a token', async () => {
    saveSession('abc', user)
    mockFetch(jsonResponse(401, { detail: 'expired' }))
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })

    await apiFetch('/rides')

    expect(getToken()).toBeNull()
    expect(assign).toHaveBeenCalledWith('/login')
  })

  it('does not redirect on a 401 without a token (e.g. a wrong password)', async () => {
    mockFetch(jsonResponse(401, { detail: 'bad login' }))
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })

    await apiFetch('/auth/login')

    expect(assign).not.toHaveBeenCalled()
  })
})

describe('readError', () => {
  it('returns a string detail', async () => {
    expect(await readError(jsonResponse(400, { detail: 'Ride is full' }))).toBe('Ride is full')
  })

  it('formats the first FastAPI validation error', async () => {
    const body = { detail: [{ loc: ['body', 'seats'], msg: 'must be positive' }] }
    expect(await readError(jsonResponse(422, body))).toBe('seats: must be positive')
  })

  it('falls back to a generic message without a JSON body', async () => {
    expect(await readError(new Response('oops', { status: 500 }))).toBe('Something went wrong (500). Please try again.')
  })
})

describe('throwIfNotOk', () => {
  it('does nothing for a successful response', async () => {
    await expect(throwIfNotOk(jsonResponse(200, {}))).resolves.toBeUndefined()
  })

  it('throws an ApiError with the status and message', async () => {
    const error = await throwIfNotOk(jsonResponse(404, { detail: 'Ride not found' })).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 404, message: 'Ride not found' })
  })
})