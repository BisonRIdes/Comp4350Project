import { describe, expect, it } from 'vitest'
import { jsonResponse, mockFetch } from '../test/utils'
import { updateProfile } from './users'

describe('updateProfile', () => {
  it('sends the changes as JSON to PATCH /users/me', async () => {
    const fetchMock = mockFetch({ 'PATCH /api/users/me': jsonResponse(200, { username: 'bucky' }) })
    const response = await updateProfile({ username: 'bucky', is_driver: true })
    expect(await response.json()).toEqual({ username: 'bucky' })
    const init = fetchMock.mock.calls[0][1]!
    expect(JSON.parse(init.body as string)).toEqual({ username: 'bucky', is_driver: true })
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
  })

  it('returns an error response as is, for the page to handle', async () => {
    mockFetch({ 'PATCH /api/users/me': jsonResponse(409, { detail: 'Username taken' }) })
    const response = await updateProfile({ username: 'taken' })
    expect(response.status).toBe(409)
  })
})
