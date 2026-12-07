import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, mockFetch } from '../test/utils'

const NOMINATIM = 'GET https://nominatim.openstreetmap.org/reverse'

// The lookup queue is module state, so every test gets a fresh copy of geocode.ts.
let reverseGeocode: typeof import('./geocode').reverseGeocode

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  ;({ reverseGeocode } = await import('./geocode'))
})

afterEach(() => {
  vi.useRealTimers()
})

const cache = () => JSON.parse(localStorage.getItem('placeNames') ?? '{}')

describe('reverseGeocode', () => {
  it('returns a cached name without a request', async () => {
    localStorage.setItem('placeNames', JSON.stringify({ '-97.137,49.808': 'Fort Garry' }))
    const fetchMock = mockFetch({})

    expect(await reverseGeocode([-97.137, 49.808])).toBe('Fort Garry')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('looks up a new point and caches the name', async () => {
    const fetchMock = mockFetch({ [NOMINATIM]: jsonResponse(200, { address: { suburb: 'St. Vital', city: 'Winnipeg' } }) })

    expect(await reverseGeocode([-97.1, 49.85])).toBe('St. Vital')

    const params = Object.fromEntries(new URL(fetchMock.mock.calls[0][0]).searchParams)
    expect(params).toEqual({ lat: '49.85', lon: '-97.1', format: 'json', zoom: '14', addressdetails: '1' })
    expect(cache()).toEqual({ '-97.100,49.850': 'St. Vital' })
  })

  it('ignores a broken cache', async () => {
    localStorage.setItem('placeNames', '{not json')
    mockFetch({ [NOMINATIM]: jsonResponse(200, { address: { town: 'Steinbach' } }) })

    expect(await reverseGeocode([-96.68, 49.53])).toBe('Steinbach')
    expect(cache()).toEqual({ '-96.680,49.530': 'Steinbach' })
  })

  it('falls back to the first part of the full name', async () => {
    mockFetch({ [NOMINATIM]: jsonResponse(200, { display_name: 'Brandon, Westman Region, Manitoba' }) })
    expect(await reverseGeocode([-99.95, 49.85])).toBe('Brandon')
  })

  it('returns null and caches nothing when there is no name', async () => {
    mockFetch({ [NOMINATIM]: jsonResponse(200, {}) })
    expect(await reverseGeocode([-98, 51])).toBeNull()
    expect(localStorage.getItem('placeNames')).toBeNull()
  })

  it('returns null when the request fails', async () => {
    mockFetch({ [NOMINATIM]: jsonResponse(429, {}) })
    expect(await reverseGeocode([-98, 52])).toBeNull()
  })

  it('still returns the name when storage is full', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    mockFetch({ [NOMINATIM]: jsonResponse(200, { address: { village: 'Gimli' } }) })
    expect(await reverseGeocode([-96.99, 50.63])).toBe('Gimli')
  })

  it('waits 1.1 seconds between requests', async () => {
    const fetchMock = mockFetch({ [NOMINATIM]: jsonResponse(200, { address: { neighbourhood: 'Osborne Village' } }) })

    const first = reverseGeocode([-97.14, 49.87])
    const second = reverseGeocode([-97.15, 49.88])
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await first).toBe('Osborne Village')

    await vi.advanceTimersByTimeAsync(1099)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(await second).toBe('Osborne Village')
  })

  it('keeps going after a failed request', async () => {
    let calls = 0
    mockFetch({
      [NOMINATIM]: () => {
        calls += 1
        if (calls === 1) throw new TypeError('Failed to fetch')
        return jsonResponse(200, { address: { city: 'Winnipeg' } })
      },
    })

    const first = reverseGeocode([-97.2, 49.9])
    const second = reverseGeocode([-97.3, 49.9])
    await expect(first).rejects.toThrow('Failed to fetch')
    await vi.advanceTimersByTimeAsync(1100)
    expect(await second).toBe('Winnipeg')
  })
})
