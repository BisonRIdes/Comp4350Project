import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UPDATES_POLL_MS } from '../constants'
import { reverseGeocode } from '../lib/geocode'
import type { RideOut } from '../lib/rides'
import { failOnConsoleError, jsonResponse, mockFetch } from '../test/utils'
import { useRides } from './useRides'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))

const ride: RideOut = {
  id: 1,
  driver_id: 2,
  driver_username: 'bison',
  departure_time: '2030-01-01T08:00:00Z',
  seats: 3,
  seats_left: 2,
  origin_label: 'Pembina & Bishop',
}
const unnamed: RideOut = { ...ride, id: 2, origin_label: undefined, origin_point: { type: 'Point', coordinates: [-97.2, 49.9] } }

// Lets pending requests and lookups finish without moving the clock.
const flush = () => act(() => vi.advanceTimersByTimeAsync(0))

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
}

beforeEach(() => {
  vi.useFakeTimers()
  failOnConsoleError()
  vi.mocked(reverseGeocode).mockResolvedValue(null)
})

afterEach(() => {
  vi.useRealTimers()
  delete (document as { hidden?: boolean }).hidden
})

describe('useRides', () => {
  it('loads the upcoming rides', async () => {
    mockFetch({ 'GET /api/rides': jsonResponse(200, [ride]) })
    const { result } = renderHook(() => useRides())
    expect(result.current.loading).toBe(true)

    await flush()

    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBe('')
    expect(result.current.rides.map((r) => r.from)).toEqual(['Pembina & Bishop'])
  })

  it('shows an error when the first load fails', async () => {
    mockFetch({ 'GET /api/rides': jsonResponse(500, {}) })
    const { result } = renderHook(() => useRides())
    await flush()
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBe("Couldn't load rides. Check that the server is running and try again.")
    expect(result.current.rides).toEqual([])
  })

  it('keeps showing rides when a later reload fails', async () => {
    let status = 200
    mockFetch({ 'GET /api/rides': () => jsonResponse(status, [ride]) })
    const { result } = renderHook(() => useRides())
    await flush()

    status = 500
    await act(() => result.current.reload())

    expect(result.current.error).toBe('')
    expect(result.current.rides).toHaveLength(1)
  })

  it('reloads on an interval and stops after unmount', async () => {
    const fetchMock = mockFetch({ 'GET /api/rides': jsonResponse(200, [ride]) })
    const { unmount } = renderHook(() => useRides())
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS))
    expect(fetchMock).toHaveBeenCalledTimes(2)

    unmount()
    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS * 3))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('skips reloads while the tab is hidden and catches up when it shows', async () => {
    const fetchMock = mockFetch({ 'GET /api/rides': jsonResponse(200, [ride]) })
    const { unmount } = renderHook(() => useRides())
    await flush()

    setHidden(true)
    await act(() => vi.advanceTimersByTimeAsync(UPDATES_POLL_MS))
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    setHidden(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    unmount()
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('names rides without a saved label from their start point', async () => {
    vi.mocked(reverseGeocode).mockResolvedValue('St. Vital')
    mockFetch({ 'GET /api/rides': jsonResponse(200, [ride, unnamed]) })
    const { result } = renderHook(() => useRides())
    await flush()

    expect(reverseGeocode).toHaveBeenCalledTimes(1)
    expect(reverseGeocode).toHaveBeenCalledWith([-97.2, 49.9])
    expect(result.current.rides.map((r) => r.from)).toEqual(['Pembina & Bishop', 'St. Vital'])
  })

  it('keeps a looked-up name on reload instead of flashing back', async () => {
    vi.mocked(reverseGeocode).mockResolvedValueOnce('St. Vital')
    mockFetch({ 'GET /api/rides': jsonResponse(200, [unnamed]) })
    const { result } = renderHook(() => useRides())
    await flush()

    // The second lookup never answers, so only the kept name can be showing.
    vi.mocked(reverseGeocode).mockReturnValue(new Promise(() => {}))
    await act(() => result.current.reload())

    expect(result.current.rides[0].from).toBe('St. Vital')
  })

  it('leaves the start empty when no name is found', async () => {
    mockFetch({ 'GET /api/rides': jsonResponse(200, [unnamed]) })
    const { result } = renderHook(() => useRides())
    await flush()
    expect(result.current.rides[0].from).toBeUndefined()
  })
})
