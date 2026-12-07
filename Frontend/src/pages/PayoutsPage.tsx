import { useEffect, useState } from 'react'
import { DashboardNavbar } from '../components/DashboardNavbar'
import { Icon } from '../components/Icon'
import { icons } from '../components/icons'
import { fetchPayoutStatus, openStripe, type PayoutStatus } from '../lib/payouts'
import { errorNotice, headingClass, primaryButton, secondaryButton } from '../styles'

const steps = [
  'A rider pays for their seat by card. The card goes straight to Stripe, never to BisonRides.',
  'Stripe moves the money to your Stripe account.',
  'Stripe sends it to your bank account or debit card automatically, on its payout schedule.',
  'If you cancel the ride or a rider cancels their seat, their refund comes back out of your Stripe balance.',
]

// Drivers set up where they get paid here. Stripe's own form collects their details, then sends them back.
export default function PayoutsPage() {
  const [status, setStatus] = useState<PayoutStatus | null>(null)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)

  useEffect(() => {
    fetchPayoutStatus()
      .then(setStatus)
      .catch((reason: Error) => setError(reason.message))
  }, [])

  async function goToStripe(page: 'onboarding' | 'dashboard') {
    setOpening(true)
    setError('')
    try {
      await openStripe(page)
    } catch (reason) {
      setError((reason as Error).message || "Couldn't reach Stripe. Try again in a minute.")
      setOpening(false)
    }
  }

  return (
    <div className="min-h-svh bg-white text-ink">
      <DashboardNavbar />

      <main className="mx-auto max-w-2xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
        <h1 className={`text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.05] ${headingClass}`}>
          Get <em className="text-subtle">paid.</em>
        </h1>
        <p className="mt-3 text-lg text-subtle">Riders pay for their seats by card, and Stripe sends the money to you.</p>

        {status === null && !error && <div aria-label="Loading payouts" className="mt-10 h-48 animate-pulse rounded-3xl bg-mist" />}

        {status === 'active' && (
          <div className="mt-10 rounded-3xl bg-mist p-6">
            <p className="flex items-center gap-3 text-lg font-medium">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-white">
                <Icon className="h-4 w-4">{icons.check}</Icon>
              </span>
              Payouts are on
            </p>
            <p className="mt-3 text-subtle">
              Riders can pay for seats on your rides. See your balance and payouts, or change where you're paid, in your
              Stripe dashboard.
            </p>
            <button type="button" onClick={() => goToStripe('dashboard')} disabled={opening} className={`${secondaryButton} mt-6 disabled:opacity-60`}>
              {opening ? 'Opening Stripe…' : 'Open my Stripe dashboard'}
              <Icon className="h-4 w-4">{icons.arrow}</Icon>
            </button>
          </div>
        )}

        {(status === 'not_started' || status === 'incomplete') && (
          <div className="mt-10 rounded-3xl bg-mist p-6">
            <p className="text-lg font-medium">{status === 'not_started' ? 'Set up payouts' : 'Stripe still needs a few details'}</p>
            <p className="mt-3 text-subtle">
              Stripe asks for your name, date of birth and the bank account or debit card you want to be paid to. It
              takes a few minutes. Until it's done, riders can't pay for seats on your rides.
            </p>
            <button type="button" onClick={() => goToStripe('onboarding')} disabled={opening} className={`${primaryButton} mt-6 disabled:opacity-60`}>
              {opening ? 'Opening Stripe…' : status === 'not_started' ? 'Set up payouts with Stripe' : 'Continue with Stripe'}
              <Icon className="h-4 w-4">{icons.arrow}</Icon>
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className={`mt-10 ${errorNotice}`}>
            {error}
          </p>
        )}

        <section className="mt-12">
          <h2 className="text-lg font-semibold tracking-tight">How you get paid</h2>
          <ol className="mt-4 space-y-3">
            {steps.map((step, index) => (
              <li key={step} className="grid grid-cols-[2rem_1fr] gap-2 text-[15px] text-subtle">
                <span className="font-serif text-lg font-semibold text-ink">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  )
}
