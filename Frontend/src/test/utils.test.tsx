import { screen } from '@testing-library/react'
import { useParams } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getToken, getUser } from '../lib/auth'
import { jsonResponse, mockFetch, renderWithRouter, signIn, testUser } from './utils'

describe('mockFetch', () => {
  it('answers a known route, more than once', async () => {
    const fetchMock = mockFetch({ 'GET /api/rides': jsonResponse(200, [{ id: 'r1' }]) })

    expect(await (await fetch('/api/rides')).json()).toEqual([{ id: 'r1' }])
    expect(await (await fetch('/api/rides?seats=2')).json()).toEqual([{ id: 'r1' }])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('matches on the method', async () => {
    mockFetch({ 'POST /api/rides': () => jsonResponse(201, { id: 'r2' }) })
    const response = await fetch('/api/rides', { method: 'POST' })
    expect(response.status).toBe(201)
  })

  // The request rejects, and the test is also failed afterwards even if the app swallowed the error.
  it.fails('fails the test on an unknown route', async () => {
    mockFetch({})
    await expect(fetch('/api/nope')).rejects.toThrow('Unexpected fetch: GET /api/nope')
  })
})

describe('renderWithRouter', () => {
  it('passes route params to the page', () => {
    function RidePage() {
      return <p>ride {useParams().rideId}</p>
    }
    renderWithRouter(<RidePage />, { path: '/rides/:rideId', route: '/rides/r1' })
    expect(screen.getByText('ride r1')).toBeInTheDocument()
  })
})

describe('signIn', () => {
  it('saves a session for the test user', () => {
    signIn()
    expect(getUser()).toEqual(testUser)
    expect(getToken()).toBe('test-token')
  })
})
