// The signed-in user and their login token (from POST /auth/login). Kept in localStorage until sign out.
export type CurrentUser = { id: string; username: string; email: string; is_driver: boolean }

export const STUDENT_EMAIL_DOMAIN = '@myumanitoba.ca'

export const usernameLength = { min: 3, max: 36 }
export const minPasswordLength = 8
// Same rules as the backend (check_strong_password in schemas.py).
export const passwordRules: { pattern: RegExp; name: string }[] = [
  { pattern: /[A-Z]/, name: 'an uppercase letter' },
  { pattern: /[a-z]/, name: 'a lowercase letter' },
  { pattern: /[0-9]/, name: 'a number' },
  { pattern: /[^A-Za-z0-9]/, name: 'a symbol' },
]

// What's wrong with a new password, or undefined if it meets every rule.
export function passwordProblem(password: string): string | undefined {
  if (password.length < minPasswordLength) return `Use at least ${minPasswordLength} characters.`
  const missing = passwordRules.filter((rule) => !rule.pattern.test(password)).map((rule) => rule.name)
  if (missing.length > 0) return `Add ${missing.join(', ')}.`
}

// Keeps only the part before the @, so a pasted or autofilled full email still works.
export function emailUsername(value: string): string {
  return value.split('@')[0].replace(/\s/g, '')
}

const KEY = 'currentUser'
const TOKEN_KEY = 'token'

export function saveSession(token: string, user: CurrentUser) {
  localStorage.setItem(TOKEN_KEY, token)
  saveUser(user)
}

// Replace the saved user, e.g. after editing the profile, so every page sees the change without a refresh.
export function saveUser({ id, username, email, is_driver }: CurrentUser) {
  localStorage.setItem(KEY, JSON.stringify({ id, username, email, is_driver }))
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

// Without a token the backend rejects every request, so a saved user alone (e.g. from before
// logging in existed) doesn't count as signed in.
export function getUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw && getToken() ? (JSON.parse(raw) as CurrentUser) : null
  } catch {
    return null
  }
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(KEY)
}
