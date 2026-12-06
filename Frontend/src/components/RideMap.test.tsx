import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRoutes } from '../hooks/useRoutes'
import { dateFormat, timeFormat } from '../lib/format'
import type { Place } from '../lib/places'
import { rideColors } from '../lib/rideColor'
import { routeKey, type Route } from '../lib/routing'
import { FakeResizeObserver, map, resetMap, resizeAll } from '../test/leafletState'
import { signIn, testUser } from '../test/utils'
import type { Ride } from './RideCard'
import { RideMap } from './RideMap'

vi.mock('react-leaflet', async () => ({ ...(await import('../test/leaflet')), ...(await import('../test/leafletState')) }))
vi.mock('../hooks/useRoutes', () => ({ useRoutes: vi.fn() }))

// GeoJSON [longitude, latitude], as the API sends them.
const campus: [number, number] = [-97.1366, 49.8075]
const fortRichmond: [number, number] = [-97.15, 49.78]
const stVital: [number, number] = [-97.1, 49.83]
const pembina: [number, number] = [-97.14, 49.8]
const flip = ([lng, lat]: readonly number[]) => [lat, lng]

const departure = '2026-12-08T13:30:00Z'
const ride = (id: string, extra: Partial<Ride> = {}): Ride => ({
  id,
  driverId: 'u2',
  from: 'Fort Richmond',
  origin: fortRichmond,
  departure,
  seatsLeft: 2,
  ...extra,
})

// The routes useRoutes has "loaded", by their stops. Anything else is still loading (undefined).
let loaded: Record<string, Route | null> = {}
function setRoute(stops: [number, number][], route: Route | null) {
  loaded[routeKey(stops)] = route
}

beforeEach(() => {
  resetMap()
  loaded = {}
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.mocked(useRoutes).mockReset().mockImplementation(() => (stops) => loaded[routeKey(stops)])
})

const data = (element: HTMLElement, name: string) => JSON.parse(element.dataset[name] ?? 'null')
const lines = () => screen.queryAllByTestId('line')
const markerWith = (text: string | RegExp) => screen.getByText(text).closest<HTMLElement>('[data-testid="marker"]')!
const askedFor = () => vi.mocked(useRoutes).mock.lastCall?.[0]

describe('RideMap', () => {
  it('shows OpenStreetMap tiles and marks campus', () => {
    render(<RideMap rides={[]} />)
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-url', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(data(markerWith('University of Manitoba'), 'position')).toEqual(flip(campus))
    expect(lines()).toHaveLength(0)
  })

  it("marks where each ride starts, with its place and departure in the tooltip", () => {
    render(<RideMap rides={[ride('r1')]} />)
    const start = markerWith(/^Fort Richmond/)
    const when = new Date(departure)
    expect(start).toHaveTextContent(`Fort Richmond · ${dateFormat.format(when)}, ${timeFormat.format(when)}`)
    expect(data(start, 'position')).toEqual(flip(fortRichmond))
    expect(start).toHaveAttribute('data-size', '16')
  })

  it('calls a start with no place name yet "Starting point"', () => {
    render(<RideMap rides={[ride('r1', { from: undefined })]} />)
    expect(markerWith(/^Starting point/)).toBeInTheDocument()
  })

  it('leaves out rides without a starting point', () => {
    render(<RideMap rides={[ride('r1', { origin: undefined })]} />)
    expect(lines()).toHaveLength(0)
    expect(screen.getAllByTestId('marker')).toHaveLength(1) // only campus
  })

  describe('routes', () => {
    it('asks for the route from the start to campus', () => {
      render(<RideMap rides={[ride('r1')]} />)
      expect(askedFor()).toEqual([[fortRichmond, campus]])
    })

    it('draws a dashed straight line until the road route has loaded', () => {
      render(<RideMap rides={[ride('r1')]} />)
      const [line] = lines()
      expect(line).toHaveAttribute('data-dashed', 'true')
      expect(data(line, 'positions')).toEqual([flip(fortRichmond), flip(campus)])
    })

    it('draws the solid road route once loaded, and shows its length and time', () => {
      const road: [number, number][] = [fortRichmond, pembina, campus]
      setRoute([fortRichmond, campus], { path: road, distanceKm: 6.24, durationMin: 11.6 })
      render(<RideMap rides={[ride('r1')]} />)

      const [line] = lines()
      expect(line).toHaveAttribute('data-dashed', 'false')
      expect(data(line, 'positions')).toEqual(road.map(flip))
      expect(markerWith(/^Fort Richmond/)).toHaveTextContent('· 6.2 km, about 12 min')
    })

    it('keeps the straight line when there is no road route', () => {
      setRoute([fortRichmond, campus], null)
      render(<RideMap rides={[ride('r1')]} />)
      expect(lines()[0]).toHaveAttribute('data-dashed', 'true')
      expect(markerWith(/^Fort Richmond/).textContent).not.toContain('km')
    })

    it("ends at the ride's own destination when it has one", () => {
      render(<RideMap rides={[ride('r1', { destination: stVital })]} />)
      expect(askedFor()).toEqual([[fortRichmond, stVital]])
      expect(data(lines()[0], 'positions')).toEqual([flip(fortRichmond), flip(stVital)])
    })
  })

  describe('colours', () => {
    it('gives each ride its own colour, matching the ride cards', () => {
      render(<RideMap rides={[ride('r1'), ride('r2', { origin: stVital, from: 'St. Vital' })]} />)
      const colors = rideColors(['r1', 'r2'])
      const [first, second] = lines()
      expect(first).toHaveAttribute('data-color', colors.get('r1'))
      expect(second).toHaveAttribute('data-color', colors.get('r2'))
      expect(colors.get('r1')).not.toBe(colors.get('r2'))
      expect(markerWith(/^Fort Richmond/).dataset.icon).toContain(`background:${colors.get('r1')}`)
    })
  })

  describe('highlighting', () => {
    it('shows every route the same when nothing is highlighted', () => {
      render(<RideMap rides={[ride('r1'), ride('r2', { origin: stVital })]} />)
      for (const line of lines()) {
        expect(line).toHaveAttribute('data-weight', '4')
        expect(line).toHaveAttribute('data-opacity', '0.85')
      }
    })

    it('makes the highlighted ride stand out and fades the others', () => {
      render(<RideMap rides={[ride('r1'), ride('r2', { origin: stVital, from: 'St. Vital' })]} highlightedId="r2" />)
      const [faded, highlighted] = lines()
      expect(highlighted).toHaveAttribute('data-weight', '6')
      expect(highlighted).toHaveAttribute('data-opacity', '1')
      expect(faded).toHaveAttribute('data-weight', '4')
      expect(faded).toHaveAttribute('data-opacity', '0.25')

      const dot = markerWith(/^St\. Vital/)
      expect(dot).toHaveAttribute('data-size', '24')
      expect(dot).toHaveAttribute('data-z', '1000')
      expect(markerWith(/^Fort Richmond/)).toHaveAttribute('data-z', '0')
    })
  })

  describe('clicking and hovering', () => {
    it('selects the ride from its dot, its route or a pickup', () => {
      const onSelect = vi.fn()
      const r1 = ride('r1', { pickups: [{ riderId: 'u5', point: pembina }] })
      render(<RideMap rides={[r1]} onSelect={onSelect} />)

      fireEvent.click(markerWith(/^Fort Richmond/))
      fireEvent.click(lines()[0])
      fireEvent.click(markerWith(/Rider pickup/))

      expect(onSelect).toHaveBeenCalledTimes(3)
      expect(onSelect).toHaveBeenNthCalledWith(1, r1)
      expect(onSelect).toHaveBeenNthCalledWith(3, r1)
    })

    it('reports which ride the pointer is over, and null when it leaves', () => {
      const onHover = vi.fn()
      render(<RideMap rides={[ride('r1', { pickups: [{ riderId: 'u5', point: pembina }] })]} onHover={onHover} />)

      for (const target of [markerWith(/^Fort Richmond/), lines()[0], markerWith(/Rider pickup/)]) {
        fireEvent.mouseOver(target)
        fireEvent.mouseOut(target)
      }

      expect(onHover.mock.calls).toEqual([['r1'], [null], ['r1'], [null], ['r1'], [null]])
    })

    it('does nothing without handlers', () => {
      render(<RideMap rides={[ride('r1')]} />)
      expect(() => {
        fireEvent.click(lines()[0])
        fireEvent.mouseOver(markerWith(/^Fort Richmond/))
      }).not.toThrow()
    })

    it('does not make campus or searched places clickable', () => {
      const onSelect = vi.fn()
      render(<RideMap rides={[]} onSelect={onSelect} searchPlaces={[place('Polo Park', stVital)]} />)
      fireEvent.click(markerWith('University of Manitoba'))
      fireEvent.click(markerWith('You searched: Polo Park'))
      expect(onSelect).not.toHaveBeenCalled()
    })
  })

  describe("riders' pickups", () => {
    it('routes through the pickups in order on the way to campus', () => {
      render(<RideMap rides={[ride('r1', { pickups: [{ riderId: 'u5', point: stVital }, { riderId: 'u6', point: pembina }] })]} />)
      expect(askedFor()).toEqual([[fortRichmond, stVital, pembina, campus]])
      expect(data(lines()[0], 'positions')).toEqual([fortRichmond, stVital, pembina, campus].map(flip))
    })

    it('numbers the stops, and tells the signed-in rider which one is theirs', () => {
      signIn()
      render(<RideMap rides={[ride('r1', { pickups: [{ riderId: 'u5', point: stVital }, { riderId: testUser.id, point: pembina }] })]} />)

      const theirs = markerWith('Rider pickup · stop 1')
      const mine = markerWith('Your pickup · stop 2')
      expect(data(theirs, 'position')).toEqual(flip(stVital))
      expect(data(mine, 'position')).toEqual(flip(pembina))
      // Hollow dots, smaller than the start.
      expect(mine.dataset.icon).toContain('background:#fff')
      expect(mine).toHaveAttribute('data-size', '14')
    })

    it("enlarges the pickups of the highlighted ride", () => {
      render(<RideMap rides={[ride('r1', { pickups: [{ riderId: 'u5', point: pembina }] })]} highlightedId="r1" />)
      const pickup = markerWith(/Rider pickup/)
      expect(pickup).toHaveAttribute('data-size', '18')
      expect(pickup).toHaveAttribute('data-z', '900')
    })
  })

  describe('previewing a requested pickup', () => {
    const previewed = ride('r1', {
      pickups: [
        { riderId: 'u5', point: stVital },
        { riderId: 'u7', point: pembina, preview: true, riderName: 'Sam' },
      ],
    })

    it('labels the requested pickup with the rider, always shown and on top', () => {
      render(<RideMap rides={[previewed]} />)
      const pickup = markerWith('Requested pickup: Sam · stop 2')
      expect(pickup.querySelector('[data-permanent="true"]')).toBeInTheDocument()
      expect(pickup).toHaveAttribute('data-z', '1100')
      expect(pickup.dataset.icon).toContain('background:#f59e0b')
      expect(pickup).toHaveAttribute('data-size', '20')
    })

    it('leaves out the name when the rider is unknown', () => {
      render(<RideMap rides={[ride('r1', { pickups: [{ riderId: 'u7', point: pembina, preview: true }] })]} highlightedId="r1" />)
      expect(markerWith('Requested pickup · stop 1')).toHaveAttribute('data-size', '22')
    })

    it('also draws the current route faintly, without the requested stop', () => {
      const current: [number, number][] = [fortRichmond, stVital, campus]
      setRoute(current, { path: current, distanceKm: 8, durationMin: 14 })
      render(<RideMap rides={[previewed]} />)

      expect(askedFor()).toEqual([[fortRichmond, stVital, pembina, campus], current])
      const [faint, withPickup] = lines()
      expect(data(faint, 'positions')).toEqual(current.map(flip))
      expect(faint).toHaveAttribute('data-opacity', '0.35')
      expect(faint).toHaveAttribute('data-dashed', 'true')
      expect(data(withPickup, 'positions')).toEqual([fortRichmond, stVital, pembina, campus].map(flip))
    })

    it('draws the faint current route as a straight line until it loads', () => {
      render(<RideMap rides={[previewed]} />)
      expect(data(lines()[0], 'positions')).toEqual([fortRichmond, stVital, campus].map(flip))
    })
  })

  describe('searched places', () => {
    it('marks each searched place with a 5 km circle around it', () => {
      render(<RideMap rides={[]} searchPlaces={[place('Polo Park', stVital)]} searchRadiusKm={5} />)
      expect(data(markerWith('You searched: Polo Park'), 'position')).toEqual(flip(stVital))
      const circle = screen.getByTestId('circle')
      expect(data(circle, 'center')).toEqual(flip(stVital))
      expect(circle).toHaveAttribute('data-radius', '5000')
    })

    it('draws no circle without a radius', () => {
      render(<RideMap rides={[]} searchPlaces={[place('Polo Park', stVital)]} />)
      expect(markerWith('You searched: Polo Park')).toBeInTheDocument()
      expect(screen.queryByTestId('circle')).not.toBeInTheDocument()
    })
  })

  describe('framing the view', () => {
    it('fits every start, pickup, searched place and campus when the map gets its size', () => {
      render(
        <RideMap
          rides={[ride('r1', { pickups: [{ riderId: 'u5', point: pembina }] })]}
          searchPlaces={[place('St. Vital', stVital)]}
        />,
      )
      act(() => resizeAll())

      expect(map.invalidateSize).toHaveBeenCalledTimes(1)
      expect(map.fitBounds).toHaveBeenCalledWith([fortRichmond, pembina, stVital, campus].map(flip), { padding: [40, 40] })
    })

    it('centres on campus when there is nothing else to show', () => {
      render(<RideMap rides={[]} />)
      act(() => resizeAll())
      expect(map.setView).toHaveBeenCalledWith(flip(campus), 13)
      expect(map.fitBounds).not.toHaveBeenCalled()
    })

    it("does not re-frame when the rides re-render with the same places, so the user's panning stays", () => {
      const { rerender } = render(<RideMap rides={[ride('r1')]} />)
      const [first] = FakeResizeObserver.all
      rerender(<RideMap rides={[ride('r1', { from: 'Fort Richmond, Winnipeg' })]} />)
      expect(FakeResizeObserver.all).toEqual([first])
      expect(first.disconnected).toBe(false)
    })

    it('re-frames when a ride moves, and stops watching when the map goes away', () => {
      const { rerender, unmount } = render(<RideMap rides={[ride('r1')]} />)
      rerender(<RideMap rides={[ride('r1', { origin: stVital })]} />)
      const [old, current] = FakeResizeObserver.all
      expect(old.disconnected).toBe(true)
      expect(current.observed).toEqual([map.container])

      unmount()
      expect(current.disconnected).toBe(true)
    })
  })

  it('draws one start marker per ride plus campus', () => {
    render(<RideMap rides={[ride('r1'), ride('r2', { origin: stVital, from: 'St. Vital' })]} />)
    const markers = screen.getAllByTestId('marker')
    expect(markers).toHaveLength(3)
    expect(within(markers[2]).getByText('University of Manitoba')).toBeInTheDocument()
  })
})

function place(name: string, coordinates: [number, number]): Place {
  return { name, detail: 'Winnipeg', label: `${name}, Winnipeg`, coordinates }
}
