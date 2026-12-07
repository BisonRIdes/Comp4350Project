import { describe, expect, it } from 'vitest'
import { jsonResponse, mockFetch } from '../test/utils'
import { distanceKm, inManitoba, reversePlace, searchPlaces } from './places'

// places.ts remembers every answer, so each test uses its own query or point.

const SEARCH = 'GET https://photon.komoot.io/api/'
const REVERSE = 'GET https://photon.komoot.io/reverse'

function feature(properties: Record<string, string>, coordinates: [number, number] = [-97.1, 49.8]) {
  return { geometry: { coordinates }, properties: { state: 'Manitoba', ...properties } }
}

function sentParams(fetchMock: ReturnType<typeof mockFetch>) {
  return Object.fromEntries(new URL(fetchMock.mock.calls[0][0]).searchParams)
}

describe('searchPlaces', () => {
  it('asks Photon for places in Manitoba near Winnipeg', async () => {
    const fetchMock = mockFetch({ [SEARCH]: jsonResponse(200, { features: [] }) })
    const signal = new AbortController().signal

    await searchPlaces('  Pembina Hwy ', signal)

    expect(sentParams(fetchMock)).toEqual({
      q: 'Pembina Hwy',
      limit: '15',
      lang: 'en',
      bbox: '-102.05,48.99,-88.9,60.0',
      lat: '49.8951',
      lon: '-97.1384',
    })
    expect(fetchMock.mock.calls[0][1]).toEqual({ signal })
  })

  it('turns features into places', async () => {
    mockFetch({
      [SEARCH]: jsonResponse(200, {
        features: [
          feature(
            { name: 'Administration Building', housenumber: '66', street: 'Chancellors Circle', city: 'Winnipeg', postcode: 'R3T 2N2' },
            [-97.13, 49.81],
          ),
        ],
      }),
    })

    expect(await searchPlaces('admin building')).toEqual([
      {
        name: 'Administration Building',
        detail: '66 Chancellors Circle, Winnipeg, R3T 2N2',
        label: 'Administration Building, 66 Chancellors Circle, Winnipeg, R3T 2N2',
        coordinates: [-97.13, 49.81],
      },
    ])
  })

  it('fills in missing names and details', async () => {
    mockFetch({
      [SEARCH]: jsonResponse(200, {
        features: [
          feature({ housenumber: '10', street: 'Main St', town: 'Selkirk' }),
          feature({ village: 'Gimli', postcode: 'R0C 1B0' }),
          feature({ county: 'Steinbach' }),
          feature({}),
        ],
      }),
    })

    const places = await searchPlaces('missing fields')

    expect(places.map(({ name, detail }) => [name, detail])).toEqual([
      ['10 Main St', 'Selkirk'],
      ['Gimli', 'R0C 1B0'],
      ['Steinbach', 'Manitoba'],
      ['Unnamed place', 'Manitoba'],
    ])
  })

  it('keeps Manitoba only, drops repeats and returns at most 5', async () => {
    mockFetch({
      [SEARCH]: jsonResponse(200, {
        features: [
          feature({ name: 'Kenora', state: 'Ontario' }),
          feature({ street: 'Regent Avenue West', city: 'Winnipeg', postcode: 'R2C 2Z1' }),
          feature({ street: 'Regent Avenue West', city: 'Winnipeg', postcode: 'R2C 4H4' }),
          ...['A', 'B', 'C', 'D', 'E'].map((name) => feature({ name })),
        ],
      }),
    })

    const places = await searchPlaces('regent')

    expect(places.map((place) => place.name)).toEqual(['Regent Avenue West', 'A', 'B', 'C', 'D'])
  })

  it('answers the same text again from memory', async () => {
    const fetchMock = mockFetch({ [SEARCH]: jsonResponse(200, { features: [feature({ name: 'Polo Park' })] }) })

    const first = await searchPlaces('polo park')
    const second = await searchPlaces('  Polo Park ')

    expect(second).toBe(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws when Photon fails', async () => {
    mockFetch({ [SEARCH]: jsonResponse(503, {}) })
    await expect(searchPlaces('broken')).rejects.toThrow('Status 503')
  })
})

describe('inManitoba', () => {
  it('is true for Winnipeg and false for Toronto', () => {
    expect(inManitoba([-97.1384, 49.8951])).toBe(true)
    expect(inManitoba([-79.38, 43.65])).toBe(false)
  })
})

describe('reversePlace', () => {
  it('returns null outside Manitoba without asking Photon', async () => {
    const fetchMock = mockFetch({})
    expect(await reversePlace([-79.38, 43.65])).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('looks up the address and keeps the exact point', async () => {
    const fetchMock = mockFetch({
      [REVERSE]: jsonResponse(200, {
        features: [feature({ housenumber: '66', street: 'Chancellors Circle', city: 'Winnipeg' }, [-97.0, 49.0])],
      }),
    })

    const place = await reversePlace([-97.13, 49.81])

    expect(place).toEqual({
      name: '66 Chancellors Circle',
      detail: 'Winnipeg',
      label: '66 Chancellors Circle, Winnipeg',
      coordinates: [-97.13, 49.81],
    })
    expect(sentParams(fetchMock)).toEqual({ lat: '49.81', lon: '-97.13', lang: 'en', limit: '1' })
  })

  it('calls a spot with no address a dropped pin', async () => {
    mockFetch({ [REVERSE]: jsonResponse(200, { features: [] }) })
    expect(await reversePlace([-98.123456, 50.654321])).toEqual({
      name: 'Dropped pin',
      detail: '50.6543, -98.1235',
      label: 'Dropped pin, 50.6543, -98.1235',
      coordinates: [-98.123456, 50.654321],
    })
  })

  it('returns null across the border and remembers it', async () => {
    const fetchMock = mockFetch({ [REVERSE]: jsonResponse(200, { features: [feature({ name: 'Kenora', state: 'Ontario' })] }) })

    expect(await reversePlace([-94.49, 49.77])).toBeNull()
    expect(await reversePlace([-94.490001, 49.770001])).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws when Photon fails', async () => {
    mockFetch({ [REVERSE]: jsonResponse(500, {}) })
    await expect(reversePlace([-97.5, 50.5])).rejects.toThrow('Status 500')
  })
})

describe('distanceKm', () => {
  it('is zero for the same point', () => {
    expect(distanceKm([-97.1, 49.8], [-97.1, 49.8])).toBe(0)
  })

  it('is about 111 km per degree of latitude', () => {
    expect(distanceKm([0, 0], [0, 1])).toBeCloseTo(111.19, 1)
  })
})
