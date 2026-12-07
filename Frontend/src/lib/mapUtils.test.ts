import { describe, expect, it } from 'vitest'
import { colorDot, dot, previewDot, TILE_ATTRIBUTION, TILE_URL, toLatLng } from './mapUtils'

const html = (icon: ReturnType<typeof dot>) => String(icon.options.html)

describe('toLatLng', () => {
  // The API sends GeoJSON [longitude, latitude]. Passing that straight to Leaflet puts Winnipeg in Antarctica.
  it('flips GeoJSON [longitude, latitude] into the [latitude, longitude] Leaflet wants', () => {
    expect(toLatLng([-97.1384, 49.8951])).toEqual([49.8951, -97.1384])
  })

  it('keeps a point in Manitoba, not near the South Pole', () => {
    const [lat, lng] = toLatLng([-97.1366, 49.8075])
    expect(lat).toBeGreaterThan(48.9)
    expect(lat).toBeLessThan(60)
    expect(lng).toBeLessThan(-88)
  })
})

describe('map tiles', () => {
  it('come from OpenStreetMap and credit its contributors', () => {
    expect(TILE_URL).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(TILE_ATTRIBUTION).toContain('OpenStreetMap</a> contributors')
    expect(TILE_ATTRIBUTION).toContain('https://www.openstreetmap.org/copyright')
  })
})

describe('dot', () => {
  it('draws a round CSS dot with the given classes, 16 px by default', () => {
    const icon = dot('bg-ink ring-white')
    expect(html(icon)).toBe('<span class="block h-full w-full rounded-full ring-4 bg-ink ring-white"></span>')
    expect(icon.options.iconSize).toEqual([16, 16])
    // No Leaflet default class, so no default pin image is requested.
    expect(icon.options.className).toBe('')
  })

  it('takes a size', () => {
    expect(dot('bg-ink', 24).options.iconSize).toEqual([24, 24])
  })
})

describe('colorDot', () => {
  it("fills the dot with the ride's colour for where the ride starts", () => {
    const icon = colorDot('hsl(10 70% 42%)')
    expect(html(icon)).toContain('background:hsl(10 70% 42%)')
    expect(html(icon)).toContain('0 0 0 4px #fff')
    expect(icon.options.iconSize).toEqual([16, 16])
  })

  it("draws a hollow dot with a coloured ring for a rider's pickup", () => {
    const icon = colorDot('hsl(20 70% 42%)', 14, true)
    expect(html(icon)).toContain('background:#fff')
    expect(html(icon)).toContain('0 0 0 3px hsl(20 70% 42%)')
    expect(icon.options.iconSize).toEqual([14, 14])
  })

  it('reuses the same icon for the same colour, size and style', () => {
    expect(colorDot('red', 18)).toBe(colorDot('red', 18))
    expect(colorDot('red', 18)).not.toBe(colorDot('red', 24))
    expect(colorDot('red', 18)).not.toBe(colorDot('red', 18, true))
    expect(colorDot('red', 18)).not.toBe(colorDot('blue', 18))
  })
})

describe('previewDot', () => {
  it('stands out in amber, ringed in the ride colour, 20 px by default', () => {
    const icon = previewDot('hsl(30 70% 42%)')
    expect(html(icon)).toContain('background:#f59e0b')
    expect(html(icon)).toContain('0 0 0 5.5px hsl(30 70% 42%)')
    expect(icon.options.iconSize).toEqual([20, 20])
  })

  it('is reused, and never mixed up with a colour dot of the same size', () => {
    expect(previewDot('green', 22)).toBe(previewDot('green', 22))
    expect(previewDot('green', 20)).not.toBe(colorDot('green', 20))
  })
})
