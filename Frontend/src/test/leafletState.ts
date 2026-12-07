// What the react-leaflet stand-in in leaflet.tsx records, for tests to read and drive.
// Call resetMap() in beforeEach.
import type { LeafletEventHandlerFnMap } from 'leaflet'
import { vi } from 'vitest'

// The one map every useMap() / useMapEvents() call gets.
export const map = {
  container: { clientWidth: 0 },
  invalidateSize: vi.fn(),
  fitBounds: vi.fn(),
  setView: vi.fn(),
  getZoom: vi.fn(() => 11),
  getContainer: vi.fn(() => map.container),
}

// What the last useMapEvents() call registered, e.g. mapEvents.click?.(event).
export const mapEvents: Record<string, ((event: never) => void) | undefined> = {}

// Stand-ins for react-leaflet's hooks (the components are in leaflet.tsx).
export const useMap = () => map

export function useMapEvents(handlers: typeof mapEvents) {
  for (const key of Object.keys(mapEvents)) delete mapEvents[key]
  Object.assign(mapEvents, handlers)
  return map
}

// The props each Marker was rendered with, in render order, for handlers like dragend.
export const markers: { position: unknown; eventHandlers?: LeafletEventHandlerFnMap }[] = []

// jsdom has no ResizeObserver. Install with vi.stubGlobal('ResizeObserver', FakeResizeObserver) and
// call resizeAll() to make every observer fire, as when a dialog opens or the window resizes.
export class FakeResizeObserver {
  static all: FakeResizeObserver[] = []
  observed: unknown[] = []
  disconnected = false
  private callback: () => void
  constructor(callback: () => void) {
    this.callback = callback
    FakeResizeObserver.all.push(this)
  }
  observe(target: unknown) {
    this.observed.push(target)
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true
  }
  fire() {
    if (!this.disconnected) this.callback()
  }
}

export function resizeAll() {
  for (const observer of FakeResizeObserver.all) observer.fire()
}

export function resetMap() {
  map.container = { clientWidth: 0 }
  for (const fn of [map.invalidateSize, map.fitBounds, map.setView]) fn.mockReset()
  map.getZoom.mockReset().mockReturnValue(11)
  map.getContainer.mockReset().mockImplementation(() => map.container)
  for (const key of Object.keys(mapEvents)) delete mapEvents[key]
  markers.length = 0
  FakeResizeObserver.all = []
}
