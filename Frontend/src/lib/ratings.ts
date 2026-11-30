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
  role: RatingRole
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

// Everyone from rides that have left that the user hasn't rated yet, newest ride first.
export async function fetchPendingRatings(): Promise<PendingRating[]> {
  const response = await apiFetch('/ratings/pending')
  await throwIfNotOk(response)
  return response.json()
}
