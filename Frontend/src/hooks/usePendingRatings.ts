import { useEffect, useState } from 'react'
import { fetchPendingRatings, type PendingRating } from '../lib/ratings'

// One ride that has left with people the user hasn't rated yet.
export type RideToRate = {
  rideId: string
  departureTime: string
  // The driver's name if the user was a rider; null if the user drove.
  driverName: string | null
  people: PendingRating[]
}

// The backend lists people newest ride first; keep that order and group them by ride.
function groupByRide(pending: PendingRating[]): RideToRate[] {
  const rides = new Map<string, RideToRate>()
  for (const person of pending) {
    const ride = rides.get(person.ride_id) ?? {
      rideId: person.ride_id,
      departureTime: person.departure_time,
      driverName: null,
      people: [],
    }
    if (person.role === 'driver') ride.driverName = person.username
    ride.people.push(person)
    rides.set(person.ride_id, ride)
  }
  return [...rides.values()]
}

// Reminders: people from rides that have left that the user hasn't rated yet, grouped by ride.
// markRated takes someone off the list after a save, without asking the server again.
export function usePendingRatings() {
  const [pending, setPending] = useState<PendingRating[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetchPendingRatings().then(
      (list) => {
        if (active) setPending(list)
      },
      () => {
        if (active) setError("Couldn't load your rides to rate. Check that the server is running and try again.")
      },
    )
    return () => {
      active = false
    }
  }, [])

  function markRated(rideId: string, userId: string) {
    setPending((list) => list && list.filter((person) => !(person.ride_id === rideId && person.user_id === userId)))
  }

  return {
    rides: groupByRide(pending ?? []),
    peopleCount: pending?.length ?? 0,
    loading: pending === null && !error,
    error,
    markRated,
  }
}
