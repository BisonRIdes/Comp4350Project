import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeResizeObserver, map, mapEvents, markers, resetMap, resizeAll } from '../test/leafletState'
import { PickerMap } from './PickerMap'

vi.mock('react-leaflet', async () => ({ ...(await import('../test/leaflet')), ...(await import('../test/leafletState')) }))

const WINNIPEG = [49.8951, -97.1384]
const pin: [number, number] = [-97.2, 49.9] // GeoJSON [longitude, latitude]

const onPick = vi.fn()

beforeEach(() => {
  resetMap()
  onPick.mockReset()
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
})

// The dialog opens and the map's box gets a real size.
function open(width = 600) {
  map.container = { clientWidth: width }
  act(() => resizeAll())
}

const data = (element: HTMLElement, name: string) => JSON.parse(element.dataset[name] ?? 'null')

describe('PickerMap', () => {
  it('shows OpenStreetMap tiles around Winnipeg, with no pin yet', () => {
    render(<PickerMap point={null} flyTo={null} onPick={onPick} />)
    expect(data(screen.getByTestId('map'), 'center')).toEqual(WINNIPEG)
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-url', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(screen.queryByTestId('marker')).not.toBeInTheDocument()
  })

  it('draws a draggable pin at the point, flipped into [latitude, longitude]', () => {
    render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
    const marker = screen.getByTestId('marker')
    expect(data(marker, 'position')).toEqual([49.9, -97.2])
    expect(marker).toHaveAttribute('data-draggable', 'true')
    expect(marker).toHaveAttribute('data-size', '24')
  })

  it('drops the pin where the map is clicked, as GeoJSON [longitude, latitude]', () => {
    render(<PickerMap point={null} flyTo={null} onPick={onPick} />)
    act(() => mapEvents.click?.({ latlng: { lat: 49.81, lng: -97.13 } } as never))
    expect(onPick).toHaveBeenCalledWith([-97.13, 49.81])
  })

  it('moves the pin where it is dragged to', () => {
    render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
    const dragend = markers.at(-1)?.eventHandlers?.dragend
    act(() => dragend?.({ target: { getLatLng: () => ({ lat: 49.85, lng: -97.15 }) } } as never))
    expect(onPick).toHaveBeenCalledWith([-97.15, 49.85])
  })

  describe('sizing inside a hidden dialog', () => {
    it('re-measures while the box is still 0 wide, but waits for a real size to frame the view', () => {
      render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
      act(() => resizeAll())
      expect(map.invalidateSize).toHaveBeenCalledTimes(1)
      expect(map.setView).not.toHaveBeenCalled()
    })

    it('frames the starting pin up close once the dialog has opened', () => {
      render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
      open()
      expect(map.invalidateSize).toHaveBeenCalled()
      expect(map.setView).toHaveBeenCalledWith([49.9, -97.2], 15)
    })

    it('frames all of Winnipeg when there is no starting pin', () => {
      render(<PickerMap point={null} flyTo={null} onPick={onPick} />)
      open()
      expect(map.setView).toHaveBeenCalledWith(WINNIPEG, 11)
    })

    it('frames only once, so later resizes and new pins do not move the view', () => {
      const { rerender } = render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
      open()
      rerender(<PickerMap point={[-97.0, 49.7]} flyTo={null} onPick={onPick} />)
      open(800)
      expect(map.setView).toHaveBeenCalledTimes(1)
      expect(map.invalidateSize).toHaveBeenCalledTimes(2)
    })

    it('watches the map box and stops watching when it closes', () => {
      const { unmount } = render(<PickerMap point={null} flyTo={null} onPick={onPick} />)
      const [observer] = FakeResizeObserver.all
      expect(observer.observed).toEqual([map.container])
      unmount()
      expect(observer.disconnected).toBe(true)
    })
  })

  describe('flying to a spot', () => {
    it('moves to the spot and zooms in to at least street level', () => {
      const { rerender } = render(<PickerMap point={null} flyTo={null} onPick={onPick} />)
      rerender(<PickerMap point={pin} flyTo={pin} onPick={onPick} />)
      expect(map.setView).toHaveBeenCalledWith([49.9, -97.2], 15)
    })

    it('keeps a closer zoom the user already chose', () => {
      map.getZoom.mockReturnValue(17)
      render(<PickerMap point={pin} flyTo={pin} onPick={onPick} />)
      expect(map.setView).toHaveBeenCalledWith([49.9, -97.2], 17)
    })

    it('does not move the map without a spot to fly to', () => {
      render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
      expect(map.setView).not.toHaveBeenCalled()
    })
  })

  it('ignores clicks on the pin itself (only the map click drops a pin)', () => {
    render(<PickerMap point={pin} flyTo={null} onPick={onPick} />)
    fireEvent.click(screen.getByTestId('marker'))
    expect(onPick).not.toHaveBeenCalled()
  })
})
