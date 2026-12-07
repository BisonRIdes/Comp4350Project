import { apiFetch, readError } from './api'

// What GET /payouts/me returns. "active" means riders can pay for seats on this driver's rides.
export type PayoutStatus = 'not_started' | 'incomplete' | 'active'

export async function fetchPayoutStatus(): Promise<PayoutStatus> {
  const response = await apiFetch('/payouts/me')
  if (!response.ok) throw new Error(await readError(response))
  return (await response.json()).status
}

// Stripe's onboarding form or the driver's Stripe dashboard. The links work once and expire,
// so the backend makes a new one each time and we go straight to it.
export async function openStripe(page: 'onboarding' | 'dashboard') {
  const response = await apiFetch(`/payouts/${page}`, { method: 'POST' })
  if (!response.ok) throw new Error(await readError(response))
  const { url }: { url: string } = await response.json()
  window.location.assign(url)
}
