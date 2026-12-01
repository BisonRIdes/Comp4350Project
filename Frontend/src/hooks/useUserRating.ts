import { useEffect, useState } from 'react'
import { fetchUserRating, type UserRating } from '../lib/ratings'

// One user's rating summary: averages as a driver and as a rider, and their newest comments.
export function useUserRating(userId: string) {
  const [loaded, setLoaded] = useState<{ userId: string; rating: UserRating | null; error: string } | null>(null)

  useEffect(() => {
    let active = true
    fetchUserRating(userId)
      .then((rating) => ({ rating, error: '' }))
      .catch(() => ({ rating: null, error: "Couldn't load ratings. Try again later." }))
      .then((result) => {
        if (active) setLoaded({ userId, ...result })
      })
    return () => {
      active = false
    }
  }, [userId])

  // Ignore a summary loaded for a different user while the new one is on its way.
  const current = loaded?.userId === userId ? loaded : null
  return { rating: current?.rating ?? null, loading: !current, error: current?.error ?? '' }
}
