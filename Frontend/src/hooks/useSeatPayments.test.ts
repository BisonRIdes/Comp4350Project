import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Payment } from '../lib/payments'
import { deferred, failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { useSeatPayments } from './useSeatPayments'

const payment = (id: string): Payment => ({ request_id: id, ride_id: `r-${id}`, amount_cents: 500, status: 'unpaid', client_secret: 'cs' })

beforeEach(() => {
  failOnConsoleError()
})

describe('useSeatPayments', () => {
  it('has nothing to load without seats', () => {
    const fetchMock = mockFetch({})
    const { result } = renderHook(() => useSeatPayments([]))
    expect(result.current).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('loads one payment per seat and leaves out ones that fail', async () => {
    mockFetch({
      'GET /api/requests/q1/payment': jsonResponse(200, payment('q1')),
      'GET /api/requests/q2/payment': jsonResponse(500, {}),
      'GET /api/requests/q3/payment': jsonResponse(200, payment('q3')),
    })
    const { result } = renderHook(() => useSeatPayments(['q1', 'q2', 'q3']))
    expect(result.current).toEqual([])

    await waitFor(() => expect(result.current).toEqual([payment('q1'), payment('q3')]))
  })

  it('does not reload for a new array with the same seats', async () => {
    const fetchMock = mockFetch({ 'GET /api/requests/q1/payment': jsonResponse(200, payment('q1')) })
    const { result, rerender } = renderHook(({ ids }) => useSeatPayments(ids), { initialProps: { ids: ['q1'] } })
    await waitFor(() => expect(result.current).toHaveLength(1))

    rerender({ ids: ['q1'] })
    expect(result.current).toEqual([payment('q1')])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reloads for different seats and hides the old ones meanwhile', async () => {
    const second = deferred<Response>()
    mockFetch({
      'GET /api/requests/q1/payment': jsonResponse(200, payment('q1')),
      'GET /api/requests/q2/payment': () => second.promise,
    })
    const { result, rerender } = renderHook(({ ids }) => useSeatPayments(ids), { initialProps: { ids: ['q1'] } })
    await waitFor(() => expect(result.current).toHaveLength(1))

    rerender({ ids: ['q2'] })
    expect(result.current).toEqual([])

    second.resolve(jsonResponse(200, payment('q2')))
    await waitFor(() => expect(result.current).toEqual([payment('q2')]))
  })

  it('ignores payments that arrive after unmount', async () => {
    const answer = deferred<Response>()
    mockFetch({ 'GET /api/requests/q1/payment': () => answer.promise })
    const { result, unmount } = renderHook(() => useSeatPayments(['q1']))
    unmount()

    answer.resolve(jsonResponse(200, payment('q1')))
    await act(async () => {})
    expect(result.current).toEqual([])
  })
})
