import { apiFetch } from './api'

// Fields PATCH /users/me accepts. Only the ones sent are changed, and new_password needs current_password.
export type ProfileChanges = {
  username?: string
  is_driver?: boolean
  current_password?: string
  new_password?: string
}

// Edits the logged-in user's account. Returns the response so the page can handle 403 and 409.
export function updateProfile(changes: ProfileChanges): Promise<Response> {
  return apiFetch('/users/me', { method: 'PATCH', body: JSON.stringify(changes) })
}
