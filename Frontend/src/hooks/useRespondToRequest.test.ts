import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { deferred, failOnConsoleError, jsonResponse, mockFetch, stubUpdates, updatesWrapper } from '../test/utils'
import { useRespondToRequest } from './useRespondToRequest'

let updates = stubUpdates()

function renderRespond() {
  return renderHook(() => useRespondToRequest('q1'), { wrapper: updatesWrapper(() => updates) })
}

beforeEach(() => {
  failOnConsoleError()
  updates = stubUpdates()
})

describe('useRespondToRequest', () => {
  it.each([
    ['accept', 'PATCH /api/requests/q1/accept'],
    ['decline', 'PATCH /api/requests/q1/decline'],
  ] as const)('%ss the request and refreshes', async (answer, route) => {
    const response = deferred<Response>()
    const fetchMock = mockFetch({ [route]: () => response.promise })
    const { result } = renderRespond()

    let done!: Promise<boolean>
    act(() => {
      done = result.current[answer]()
    })
    expect(result.current.busy).toBe(answer)

    response.resolve(jsonResponse(200, {}))
    let ok: boolean | undefined
    await act(async () => {
      ok = await done
    })

    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(updates.refresh).toHaveBeenCalledTimes(1)
    expect(result.current.busy).toBeNull()
    expect(result.current.error).toBe('')
  })

  it.each([
    [404, 'This request was cancelled.'],
    [409, 'This request was already answered.'],
  ])('reports a %i and refreshes so the card goes away', async (status, message) => {
    mockFetch({ 'PATCH /api/requests/q1/accept': jsonResponse(status, { detail: 'nope' }) })
    const { result } = renderRespond()

    let ok: boolean | undefined
    await act(async () => {
      ok = await result.current.accept()
    })

    expect(ok).toBe(false)
    expect(result.current.error).toBe(message)
    expect(result.current.busy).toBeNull()
    expect(updates.refresh).toHaveBeenCalledTimes(1)
  })

  it.each([
    [400, 'This ride is full.'],
    [403, "Only the ride's driver can answer this request."],
    [500, 'Something went wrong. Try again.'],
  ])('reports a %i without refreshing', async (status, message) => {
    mockFetch({ 'PATCH /api/requests/q1/decline': jsonResponse(status, { detail: 'nope' }) })
    const { result } = renderRespond()

    await act(() => result.current.decline())

    expect(result.current.error).toBe(message)
    expect(updates.refresh).not.toHaveBeenCalled()
  })

  it('reports a request that never reached the server', async () => {
    mockFetch({
      'PATCH /api/requests/q1/accept': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const { result } = renderRespond()
    await act(() => result.current.accept())
    expect(result.current.error).toBe('Something went wrong. Try again.')
  })

  it('clears the last error when trying again', async () => {
    let status = 500
    mockFetch({ 'PATCH /api/requests/q1/accept': () => jsonResponse(status, {}) })
    const { result } = renderRespond()
    await act(() => result.current.accept())
    expect(result.current.error).not.toBe('')

    status = 200
    await act(() => result.current.accept())
    expect(result.current.error).toBe('')
  })
})
