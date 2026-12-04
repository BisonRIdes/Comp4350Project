import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, mockFetch } from '../test/utils'
import { findMyPlace, getCurrentPoint } from './location'

const PERMISSION_DENIED = 1
const POSITION_UNAVAILABLE = 2

// Each test uses its own point, because places.ts remembers reverse lookups.
function stubPosition(longitude: number, latitude: number) {
  const getCurrentPosition = vi.fn((success: PositionCallback, _error?: PositionErrorCallback, _options?: PositionOptions) => success({ coords: { longitude, latitude } } as GeolocationPosition))
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  return getCurrentPosition
}

function stubPositionError(code: number) {
  const getCurrentPosition = vi.fn((_success: PositionCallback, error: PositionErrorCallback) =>
    error({ code, PERMISSION_DENIED } as GeolocationPositionError),
  )
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
}

afterEach(() => {
  delete (navigator as { geolocation?: Geolocation }).geolocation
})

describe('getCurrentPoint', () => {
  it('returns the position as [longitude, latitude]', async () => {
    const getCurrentPosition = stubPosition(-97.13, 49.81)
    expect(await getCurrentPoint()).toEqual([-97.13, 49.81])
    expect(getCurrentPosition.mock.calls[0][2]).toEqual({ enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 })
  })

  it('explains how to allow access when permission is denied', async () => {
    stubPositionError(PERMISSION_DENIED)
    await expect(getCurrentPoint()).rejects.toThrow(
      "Location access is blocked. Allow it in your browser's site settings, or pick the spot on the map.",
    )
  })

  it('asks to try again on any other error', async () => {
    stubPositionError(POSITION_UNAVAILABLE)
    await expect(getCurrentPoint()).rejects.toThrow("Couldn't find your location. Try again, or pick the spot on the map.")
  })

  it('says so when the browser has no geolocation', async () => {
    expect('geolocation' in navigator).toBe(false)
    await expect(getCurrentPoint()).rejects.toThrow("Your browser can't share your location.")
  })
})

describe('findMyPlace', () => {
  it('returns the address where the user is', async () => {
    stubPosition(-97.2, 49.9)
    mockFetch({
      'GET https://photon.komoot.io/reverse': jsonResponse(200, {
        features: [{ geometry: { coordinates: [-97.2, 49.9] }, properties: { state: 'Manitoba', name: 'Polo Park', city: 'Winnipeg' } }],
      }),
    })

    expect(await findMyPlace()).toEqual({
      name: 'Polo Park',
      detail: 'Winnipeg',
      label: 'Polo Park, Winnipeg',
      coordinates: [-97.2, 49.9],
    })
  })

  it('refuses a location outside Manitoba', async () => {
    stubPosition(-79.38, 43.65)
    mockFetch({})
    await expect(findMyPlace()).rejects.toThrow("You seem to be outside Manitoba, so your location can't be used.")
  })

  it('says when the address lookup fails', async () => {
    stubPosition(-97.3, 49.7)
    mockFetch({ 'GET https://photon.komoot.io/reverse': jsonResponse(500, {}) })
    await expect(findMyPlace()).rejects.toThrow("Found your location but couldn't look up its address.")
  })

  it('passes on location errors', async () => {
    stubPositionError(PERMISSION_DENIED)
    await expect(findMyPlace()).rejects.toThrow('Location access is blocked.')
  })
})
