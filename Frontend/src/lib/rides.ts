import { apiFetch, throwIfNotOk } from './api'
import type { Pickup, Ride } from '../components/RideCard'

// Every ride goes to campus for now.
export const DESTINATION = 'University of Manitoba'
// Fort Garry campus, GeoJSON order: [longitude, latitude].
export const DESTINATION_POINT: [number, number] = [-97.1366, 49.8075]

// What GET /rides returns (RideOut).
export type RideOut = {
  id: string | number
  driver_id: string | number
  driver_username: string
  departure_time: string
  seats: number
  seats_left: number // seats not yet taken by accepted riders
  origin_point?: { type: string; coordinates: [number, number] }
  origin_label?: string
  // Not returned yet; every ride goes to campus (DESTINATION_POINT) until it is.
  destination_point?: { type: string; coordinates: [number, number] }
  destination_label?: string
  price_cents?: number | null // null for rides posted before prices were saved
  driver_rating?: number | null // the driver's average stars from riders, null until someone rates them
  driver_rating_count?: number
}

const departureFormat = new Intl.DateTimeFormat('en-CA', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

// e.g. "Tue, Nov 10, 8:15 a.m."
export const formatDeparture = (iso: string) => departureFormat.format(new Date(iso))

// e.g. "Pembina & Bishop → University of Manitoba", or just the destination until the start is known.
export const routeLabel = (ride: Ride) => (ride.from ? `${ride.from} → ${ride.to}` : (ride.to ?? DESTINATION))

export function toRide(raw: RideOut): Ride {
  return {
    id: String(raw.id),
    driverId: String(raw.driver_id),
    driver: raw.driver_username,
    from: raw.origin_label,
    to: raw.destination_label ?? DESTINATION,
    origin: raw.origin_point?.coordinates,
    destination: raw.destination_point?.coordinates ?? DESTINATION_POINT,
    departure: raw.departure_time,
    price: raw.price_cents == null ? undefined : raw.price_cents / 100,
    seatsLeft: raw.seats_left,
    rating: raw.driver_rating,
    ratingCount: raw.driver_rating_count,
  }
}

// <input type="datetime-local"> needs "YYYY-MM-DDTHH:mm" in local time.
export function toLocalInputValue(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

// Rides that haven't left yet, in the API's shape.
export async function fetchUpcomingRides(): Promise<RideOut[]> {
  const response = await apiFetch('/rides')
  if (!response.ok) throw new Error(`Status ${response.status}`)
  const data: RideOut[] = await response.json()
  const now = Date.now()
  return data.filter((raw) => new Date(raw.departure_time).getTime() > now)
}

// One ride by id (GET /rides/{id}). Returns the response so the page can handle 404.
export function fetchRide(id: string): Promise<Response> {
  return apiFetch(`/rides/${id}`)
}

// What GET /rides/{id}/detours returns (RideDetours).
type RideDetoursOut = {
  ride_id: string
  detours: { owner_id: string; detour_point: { type: string; coordinates: [number, number] } }[]
}

// Where the ride's accepted riders get picked up, in the order the driver stops (furthest from
// campus first). Only the driver and the ride's riders may see them; anyone else gets 403 (thrown).
export async function fetchPickups(rideId: string): Promise<Pickup[]> {
  const response = await apiFetch(`/rides/${rideId}/detours`)
  await throwIfNotOk(response)
  const data: RideDetoursOut = await response.json()
  return data.detours.map((detour) => ({ riderId: detour.owner_id, point: detour.detour_point.coordinates }))
}

// The fields PATCH /rides/{id} accepts (UpdateRideBody). Send only the ones that changed.
export type RideChanges = {
  origin_point?: { type: 'Point'; coordinates: [number, number] }
  // Not saved by the backend yet and dropped before the "no fields" check, so only send it
  // together with origin_point; on its own the PATCH would fail with 422 (see README TODO).
  origin_label?: string
  departure_time?: string
  seats?: number
}

// Edit one of the driver's own rides. Returns the response so the page can handle 403, 404 and 422.
export function updateRide(id: string, changes: RideChanges): Promise<Response> {
  return apiFetch(`/rides/${id}`, { method: 'PATCH', body: JSON.stringify(changes) })
}

// Delete one of the driver's own rides. Returns the response so the page can handle 403, 404 and 409.
export function deleteRide(id: string): Promise<Response> {
  return apiFetch(`/rides/${id}`, { method: 'DELETE' })
}
