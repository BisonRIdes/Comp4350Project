import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deferred, jsonResponse, mockFetch } from '../test/utils'

// routing.ts keeps a cache and a request queue for the whole app, so every test loads a fresh copy.
let routing: typeof import('./routing')
beforeEach(async () => {
  vi.resetModules()
  routing = await import('./routing')
})

const OSRM = 'https://router.project-osrm.org/route/v1/driving'
const start: [number, number] = [-97.2, 49.9]
const campus: [number, number] = [-97.1366, 49.8075]
const pickup: [number, number] = [-97.15, 49.85]
const KEY = '-97.20000,49.90000;-97.13660,49.80750'

function osrm(distance = 12400, duration = 1080, coordinates: [number, number][] = [start, campus]) {
  return jsonResponse(200, { code: 'Ok', routes: [{ distance, duration, geometry: { coordinates } }] })
}

describe('routeKey', () => {
  it('joins the stops in order, rounded to about a metre', () => {
    expect(routing.routeKey([start, campus])).toBe(KEY)
    expect(routing.routeKey([[-97.2000001, 49.8999999], campus])).toBe(KEY)
  })

  it('keeps the order, so the same stops reversed are a different route', () => {
    expect(routing.routeKey([campus, start])).not.toBe(routing.routeKey([start, campus]))
  })
})

describe('getRoute', () => {
  it('asks OSRM for the full road line through the stops and converts the units', async () => {
    const fetchMock = mockFetch({ [`GET ${OSRM}/${KEY}`]: osrm(12400, 1080, [start, pickup, campus]) })

    const route = await routing.getRoute([start, campus])

    expect(fetchMock).toHaveBeenCalledWith(`${OSRM}/${KEY}?overview=full&geometries=geojson`)
    expect(route).toEqual({ path: [start, pickup, campus], distanceKm: 12.4, durationMin: 18 })
  })

  it('sends detours as extra stops between the start and the end', async () => {
    const fetchMock = mockFetch({ [`GET ${OSRM}/-97.20000,49.90000;-97.15000,49.85000;-97.13660,49.80750`]: osrm() })
    await routing.getRoute([start, pickup, campus])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('gives null when no road route exists', async () => {
    mockFetch({ [`GET ${OSRM}/${KEY}`]: jsonResponse(200, { code: 'NoRoute' }) })
    expect(await routing.getRoute([start, campus])).toBeNull()
  })

  it('gives null when OSRM answers Ok without any route', async () => {
    mockFetch({ [`GET ${OSRM}/${KEY}`]: jsonResponse(200, { code: 'Ok', routes: [] }) })
    expect(await routing.getRoute([start, campus])).toBeNull()
  })

  it('fetches the same route only once, even when asked again before it arrives', async () => {
    const fetchMock = mockFetch({ [`GET ${OSRM}/${KEY}`]: osrm() })

    const [first, second] = await Promise.all([routing.getRoute([start, campus]), routing.getRoute([start, campus])])
    const later = await routing.getRoute([[-97.2000001, 49.9], campus])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(second).toBe(first)
    expect(later).toBe(first)
  })

  it('remembers that there is no route, so it does not ask again', async () => {
    const fetchMock = mockFetch({ [`GET ${OSRM}/${KEY}`]: jsonResponse(200, { code: 'NoRoute' }) })
    await routing.getRoute([start, campus])
    await routing.getRoute([start, campus])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws when OSRM fails, and tries again on the next call', async () => {
    let calls = 0
    const fetchMock = mockFetch({ [`GET ${OSRM}/${KEY}`]: () => (++calls === 1 ? jsonResponse(503, {}) : osrm()) })

    await expect(routing.getRoute([start, campus])).rejects.toThrow('Status 503')
    expect(await routing.getRoute([start, campus])).toMatchObject({ distanceKm: 12.4 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('throws when the server cannot be reached, and tries again on the next call', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(osrm())
    vi.stubGlobal('fetch', fetchMock)

    await expect(routing.getRoute([start, campus])).rejects.toThrow('Failed to fetch')
    expect(await routing.getRoute([start, campus])).toMatchObject({ durationMin: 18 })
  })

  // The public OSRM server is a shared demo server, so a map with many rides must not flood it.
  it('sends one request at a time', async () => {
    const first = deferred<Response>()
    const fetchMock = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(osrm())
    vi.stubGlobal('fetch', fetchMock)

    const a = routing.getRoute([start, campus])
    const b = routing.getRoute([pickup, campus])
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    first.resolve(osrm())
    await Promise.all([a, b])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toContain('-97.15000,49.85000;-97.13660,49.80750')
  })

  it('keeps the queue going after a request fails', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(osrm())
    vi.stubGlobal('fetch', fetchMock)

    const failed = routing.getRoute([start, campus])
    const next = routing.getRoute([pickup, campus])

    await expect(failed).rejects.toThrow()
    expect(await next).toMatchObject({ distanceKm: 12.4 })
  })
})

describe('formatDistance', () => {
  it('shows metres under 1 km', () => {
    expect(routing.formatDistance(0.85)).toBe('850 m')
    expect(routing.formatDistance(0.0004)).toBe('0 m')
  })

  it('shows one decimal under 100 km', () => {
    expect(routing.formatDistance(1)).toBe('1.0 km')
    expect(routing.formatDistance(12.44)).toBe('12.4 km')
    expect(routing.formatDistance(99.9)).toBe('99.9 km')
  })

  it('shows whole kilometres from 100 km', () => {
    expect(routing.formatDistance(100)).toBe('100 km')
    expect(routing.formatDistance(127.6)).toBe('128 km')
  })
})

describe('formatDuration', () => {
  it('shows minutes under an hour, and never less than 1 min', () => {
    expect(routing.formatDuration(8.4)).toBe('8 min')
    expect(routing.formatDuration(0.2)).toBe('1 min')
    expect(routing.formatDuration(0)).toBe('1 min')
    expect(routing.formatDuration(59.4)).toBe('59 min')
  })

  it('shows hours and minutes, or just hours when even', () => {
    expect(routing.formatDuration(85)).toBe('1 h 25 min')
    expect(routing.formatDuration(59.6)).toBe('1 h')
    expect(routing.formatDuration(120)).toBe('2 h')
  })
})
