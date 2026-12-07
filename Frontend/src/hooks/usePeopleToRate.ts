import { useEffect, useState } from 'react'
import { ApiError } from '../lib/api'
import { fetchPeopleToRate, type RateablePerson, type Rating } from '../lib/ratings'

// What to show when the list can't be loaded, by HTTP status.
const loadErrors: Record<number, string> = {
  // Not the driver or an accepted rider (pages only show the list to people on the ride).
  403: 'You can rate people here once you are on this ride.',
  404: 'This ride no longer exists.',
}
const fallbackError = "Couldn't load who you can rate. Try again later."

// Everyone the signed-in user can rate on one ride, with their own rating of each so far.
// replaceRating puts a just-saved rating into the list, so the page doesn't reload it.
export function usePeopleToRate(rideId: string) {
  const [loaded, setLoaded] = useState<{ rideId: string; people: RateablePerson[]; error: string } | null>(null)

  useEffect(() => {
    let active = true
    fetchPeopleToRate(rideId)
      .then((people) => ({ people, error: '' }))
      .catch((caught: unknown) => ({
        people: [],
        error: caught instanceof ApiError ? (loadErrors[caught.status] ?? fallbackError) : fallbackError,
      }))
      .then((result) => {
        if (active) setLoaded({ rideId, ...result })
      })
    return () => {
      active = false
    }
  }, [rideId])

  function replaceRating(rating: Rating) {
    setLoaded(
      (current) =>
        current && {
          ...current,
          people: current.people.map((person) =>
            person.user_id === rating.ratee_id ? { ...person, my_rating: rating } : person,
          ),
        },
    )
  }

  // Ignore a list loaded for a different ride while the new one is on its way.
  const current = loaded?.rideId === rideId ? loaded : null
  return { people: current?.people ?? [], loading: !current, error: current?.error ?? '', replaceRating }
}
