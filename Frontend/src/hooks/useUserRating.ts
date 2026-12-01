import { useEffect, useState } from 'react'
import { fetchUserRating, type RatingRole, type UserRating } from '../lib/ratings'

// One user's rating summary: averages as a driver and as a rider, and their newest comments.
// With a role, only comments about them in that role (e.g. 'driver' when deciding to ride with them).
export function useUserRating(userId: string, role?: RatingRole) {
  // Which user and role the summary is for, so a different one never shows the last one's data.
  const key = `${userId}:${role ?? ''}`
  const [loaded, setLoaded] = useState<{ key: string; rating: UserRating | null; error: string } | null>(null)

  useEffect(() => {
    let active = true
    fetchUserRating(userId, role)
      .then((rating) => ({ rating, error: '' }))
      .catch(() => ({ rating: null, error: "Couldn't load ratings. Try again later." }))
      .then((result) => {
        if (active) setLoaded({ key: `${userId}:${role ?? ''}`, ...result })
      })
    return () => {
      active = false
    }
  }, [userId, role])

  const current = loaded?.key === key ? loaded : null
  return { rating: current?.rating ?? null, loading: !current, error: current?.error ?? '' }
}
