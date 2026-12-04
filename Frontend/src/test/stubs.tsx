// Simple stand-ins for components that are out of scope (maps, payments) or tested on their own
// (AddressInput). Use as: vi.mock('../components/AddressInput', () => import('../test/stubs'))
import { useState, type ComponentProps } from 'react'
import { useLocation } from 'react-router'
import type { AddressInput as RealAddressInput } from '../components/AddressInput'
import type { Ride } from '../components/RideCard'
import type { RideMap as RealRideMap } from '../components/RideMap'
import type { SeatActions as RealSeatActions } from '../components/SeatActions'
import { stubPlace } from './fixtures'

// A text box (calls onChange) and a "Pick <label>" button (calls onSelect with stubPlace).
export function AddressInput({ label, value, onChange, onSelect, error }: ComponentProps<typeof RealAddressInput>) {
  return (
    <div>
      <label>
        {label}
        <input value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
      <button type="button" onClick={() => onSelect(stubPlace)}>
        Pick {label}
      </button>
      {error && <p>{error}</p>}
    </div>
  )
}

// One button per ride ("Map dot <id>") that selects it, and hovering it reports the hover.
export function RideMap({ rides, onSelect, onHover, highlightedId, searchPlaces = [] }: ComponentProps<typeof RealRideMap>) {
  return (
    <div aria-label="Map">
      {rides.map((ride: Ride) => (
        <button
          key={ride.id}
          type="button"
          onClick={() => onSelect?.(ride)}
          onMouseEnter={() => onHover?.(ride.id)}
          onMouseLeave={() => onHover?.(null)}
        >
          Map dot {ride.id}
          {ride.id === highlightedId ? ' (highlighted)' : ''}
          {ride.pickups?.length ? ` with ${ride.pickups.length} pickups` : ''}
        </button>
      ))}
      {searchPlaces.length > 0 && <p>Map search: {searchPlaces.map((place) => place.label).join(', ')}</p>}
    </div>
  )
}
export const LazyRideMap = RideMap

// Shows where the app navigated to, for the catch-all route in renderPage.
export function Landed() {
  const location = useLocation()
  return <p>Now at {location.pathname + location.search}</p>
}

// The seat's status and payment, and a "Cancel seat" button that shows what onCancel returns.
export function SeatActions({ status, payment, onCancel }: ComponentProps<typeof RealSeatActions>) {
  const [message, setMessage] = useState('')
  return (
    <div>
      <p>
        Seat {status}
        {payment ? `, payment ${payment.status}` : ''}
      </p>
      <button type="button" onClick={async () => setMessage(await onCancel())}>
        Cancel seat
      </button>
      {message && <p>{message}</p>}
    </div>
  )
}
