import { apiFetch, throwIfNotOk } from './api'

// Limits the backend enforces, so forms can show them before sending.
export const MAX_STARS = 5
export const RATING_COMMENT_LENGTH = 500

// The rated person's side of the ride (RatingRole in openapi.yaml).
export type RatingRole = 'driver' | 'rider'

// A rating as the backend returns it (Rating).
export type Rating = {
  id: string
  ride_id: string
  rater_id: string
  ratee_id: string
  ratee_role: RatingRole
  stars: number
  comment: string | null
  created_at: string
  updated_at: string // when the stars or comment last changed
}

// Someone the user can rate on one ride, with the user's own rating of them so far (RateablePerson).
export type RateablePerson = {
  user_id: string
  username: string
  role: RatingRole
  my_rating: Rating | null
}

// Someone from a ride that has left whom the user hasn't rated yet (PendingRating).
export type PendingRating = {
  ride_id: string
  departure_time: string
  user_id: string
  username: string
  role: RatingRole // their role on that ride
  your_role: RatingRole // the user's own role on that ride
}

// A user's average stars in one role and how many ratings it's from; average is null until rated.
export type RatingStats = {
  average: number | null
  count: number
}

// A comment someone left about this user. Who wrote it is never sent.
export type RatingComment = {
  stars: number
  comment: string
  role: RatingRole // the rated user's role on that ride
  updated_at: string
}

// How a user has been rated as a driver and as a rider (UserRating).
export type UserRating = {
  user_id: string
  as_driver: RatingStats
  as_rider: RatingStats
  recent_comments: RatingComment[] // up to 5, both roles, most recently changed first
}

// Rate someone on a ride, or change the rating already given. The same call does both:
// the backend answers 201 the first time and 200 after. A blank comment is sent as none.
export async function saveRating(rideId: string, userId: string, stars: number, comment: string): Promise<Rating> {
  const response = await apiFetch(`/rides/${rideId}/ratings/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ stars, comment: comment.trim() || null }),
  })
  await throwIfNotOk(response)
  return response.json()
}

// Everyone the user can rate on a ride: the driver gets their riders, a rider gets the driver.
// Throws an ApiError with status 403 if the user isn't on the ride.
export async function fetchPeopleToRate(rideId: string): Promise<RateablePerson[]> {
  const response = await apiFetch(`/rides/${rideId}/ratings/people`)
  await throwIfNotOk(response)
  return response.json()
}

// A user's averages as a driver and as a rider, and the newest comments about them. With a role,
// only comments about them in that role come back (the averages still cover both).
export async function fetchUserRating(userId: string, role?: RatingRole): Promise<UserRating> {
  const response = await apiFetch(`/users/${userId}/rating${role ? `?role=${role}` : ''}`)
  await throwIfNotOk(response)
  return response.json()
}

// Everyone from rides that have left that the user hasn't rated yet, newest ride first.
export async function fetchPendingRatings(): Promise<PendingRating[]> {
  const response = await apiFetch('/ratings/pending')
  await throwIfNotOk(response)
  return response.json()
}
