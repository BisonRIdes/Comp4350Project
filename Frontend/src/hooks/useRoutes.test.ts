import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoute, type Route } from '../lib/routing'
import { deferred, failOnConsoleError } from '../test/utils'
import { useRoutes } from './useRoutes'

// Keep routeKey and the formatters real; only the network call is replaced.
vi.mock('../lib/routing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/routing')>()),
  getRoute: vi.fn(),
}))

const start: [number, number] = [-97.2, 49.9]
const campus: [number, number] = [-97.1366, 49.8075]
const other: [number, number] = [-97.05, 49.88]
const route = (distanceKm: number): Route => ({ path: [start, campus], distanceKm, durationMin: 10 })

beforeEach(() => {
  vi.mocked(getRoute).mockReset()
})

describe('useRoutes', () => {
  it('is undefined while loading, then gives the route for those stops', async () => {
    const answer = deferred<Route | null>()
    vi.mocked(getRoute).mockReturnValue(answer.promise)

    const { result } = renderHook(() => useRoutes([[start, campus]]))
    expect(result.current([start, campus])).toBeUndefined()

    await act(async () => answer.resolve(route(12.4)))
    expect(result.current([start, campus])).toEqual(route(12.4))
  })

  it('finds a route by its stops, even in a new array with nearly the same numbers', async () => {
    vi.mocked(getRoute).mockResolvedValue(route(5))
    const { result } = renderHook(() => useRoutes([[start, campus]]))
    await waitFor(() => expect(result.current([start, campus])).toBeDefined())
    expect(result.current([[-97.2000001, 49.9], [...campus]])).toEqual(route(5))
  })

  it('fetches every distinct list of stops once', async () => {
    vi.mocked(getRoute).mockImplementation(async (stops) => route(stops[0][0] === start[0] ? 1 : 2))

    const { result } = renderHook(() => useRoutes([[start, campus], [other, campus], [start, campus]]))

    await waitFor(() => expect(result.current([other, campus])).toEqual(route(2)))
    expect(result.current([start, campus])).toEqual(route(1))
    expect(getRoute).toHaveBeenCalledTimes(2)
    expect(getRoute).toHaveBeenCalledWith([start, campus])
    expect(getRoute).toHaveBeenCalledWith([other, campus])
  })

  it('skips lists with fewer than two stops, and fetches nothing for an empty list', () => {
    renderHook(() => useRoutes([[start], [], []]))
    expect(getRoute).not.toHaveBeenCalled()
  })

  it('does not fetch again when rendered with the same stops in new arrays', async () => {
    vi.mocked(getRoute).mockResolvedValue(route(3))
    const { result, rerender } = renderHook(({ lists }) => useRoutes(lists), { initialProps: { lists: [[start, campus]] } })
    await waitFor(() => expect(result.current([start, campus])).toBeDefined())

    rerender({ lists: [[[...start], [...campus]]] })
    expect(getRoute).toHaveBeenCalledTimes(1)
  })

  it('fetches the new stops when they change, keeping routes it already has', async () => {
    vi.mocked(getRoute).mockImplementation(async (stops) => route(stops.length))
    const { result, rerender } = renderHook(({ lists }) => useRoutes(lists), { initialProps: { lists: [[start, campus]] } })
    await waitFor(() => expect(result.current([start, campus])).toEqual(route(2)))

    rerender({ lists: [[start, other, campus]] })

    await waitFor(() => expect(result.current([start, other, campus])).toEqual(route(3)))
    expect(result.current([start, campus])).toEqual(route(2))
  })

  it('gives null when there is no road route', async () => {
    vi.mocked(getRoute).mockResolvedValue(null)
    const { result } = renderHook(() => useRoutes([[start, campus]]))
    await waitFor(() => expect(result.current([start, campus])).toBeNull())
  })

  it('stays undefined when the routing server cannot be reached, so the map draws a straight line', async () => {
    failOnConsoleError()
    const answer = deferred<Route | null>()
    vi.mocked(getRoute).mockReturnValue(answer.promise)
    const { result } = renderHook(() => useRoutes([[start, campus]]))

    await act(async () => answer.reject(new Error('Status 503')))
    expect(result.current([start, campus])).toBeUndefined()
  })

  it('ignores an answer that arrives after unmounting', async () => {
    failOnConsoleError()
    const answer = deferred<Route | null>()
    vi.mocked(getRoute).mockReturnValue(answer.promise)
    const { result, unmount } = renderHook(() => useRoutes([[start, campus]]))

    unmount()
    await act(async () => answer.resolve(route(9)))
    expect(result.current([start, campus])).toBeUndefined()
  })
})
