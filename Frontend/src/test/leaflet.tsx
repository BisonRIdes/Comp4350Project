// A stand-in for react-leaflet, which can't draw a real map in jsdom. Each layer renders a plain
// element whose data-* attributes show what the app asked Leaflet to draw, and its event handlers
// are wired to DOM events (click, mouseover, mouseout) so tests can fire them.
// The hooks (useMap, useMapEvents) and what the stand-in records live in leafletState.ts. Use as:
//   vi.mock('react-leaflet', async () => ({ ...(await import('../test/leaflet')), ...(await import('../test/leafletState')) }))
import type { DivIcon, LeafletEventHandlerFnMap, PathOptions } from 'leaflet'
import type { ReactNode } from 'react'
import { markers } from './leafletState'

const json = (value: unknown) => JSON.stringify(value)

// DOM handlers for the Leaflet events the app uses.
function events(handlers?: LeafletEventHandlerFnMap) {
  return {
    onClick: () => handlers?.click?.({} as never),
    onMouseOver: () => handlers?.mouseover?.({} as never),
    onMouseOut: () => handlers?.mouseout?.({} as never),
  }
}

export function MapContainer({ children, center, zoom }: { children?: ReactNode; center: unknown; zoom: number }) {
  return (
    <div data-testid="map" data-center={json(center)} data-zoom={zoom}>
      {children}
    </div>
  )
}

export function TileLayer({ url, attribution }: { url: string; attribution: string }) {
  return <div data-testid="tiles" data-url={url} data-attribution={attribution} />
}

export function Polyline({
  positions,
  pathOptions = {},
  eventHandlers,
}: {
  positions: unknown
  pathOptions?: PathOptions
  eventHandlers?: LeafletEventHandlerFnMap
}) {
  return (
    <div
      data-testid="line"
      data-positions={json(positions)}
      data-color={pathOptions.color}
      data-weight={pathOptions.weight}
      data-opacity={pathOptions.opacity}
      data-dashed={String(Boolean(pathOptions.dashArray))}
      {...events(eventHandlers)}
    />
  )
}

export function Circle({ center, radius }: { center: unknown; radius: number }) {
  return <div data-testid="circle" data-center={json(center)} data-radius={radius} />
}

export function Marker({
  position,
  icon,
  zIndexOffset,
  draggable,
  eventHandlers,
  children,
}: {
  position: unknown
  icon?: DivIcon
  zIndexOffset?: number
  draggable?: boolean
  eventHandlers?: LeafletEventHandlerFnMap
  children?: ReactNode
}) {
  markers.push({ position, eventHandlers })
  const size = icon?.options.iconSize
  return (
    <div
      data-testid="marker"
      data-position={json(position)}
      data-size={Array.isArray(size) ? size[0] : undefined}
      data-icon={typeof icon?.options.html === 'string' ? icon.options.html : undefined}
      data-z={zIndexOffset ?? 0}
      data-draggable={String(Boolean(draggable))}
      {...events(eventHandlers)}
    >
      {children}
    </div>
  )
}

export function Tooltip({ children, permanent }: { children?: ReactNode; permanent?: boolean }) {
  return <span data-permanent={String(Boolean(permanent))}>{children}</span>
}
