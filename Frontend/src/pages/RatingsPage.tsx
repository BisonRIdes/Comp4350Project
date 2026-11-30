import { useId, useState } from 'react'
import { Link } from 'react-router'
import { DashboardNavbar } from '../components/DashboardNavbar'
import { Icon } from '../components/Icon'
import { icons } from '../components/icons'
import { RateOnRide } from '../components/RateOnRide'
import { usePendingRatings, type RideToRate } from '../hooks/usePendingRatings'
import { formatDeparture } from '../lib/rides'
import { errorNotice, headingClass } from '../styles'

const leftToRate = (count: number) =>
  count === 0 ? 'Everyone rated' : `${count} ${count === 1 ? 'person' : 'people'} to rate`

// One ride: when it left, the user's part in it, and who's left to rate. Opening it shows everyone
// on the ride, rated or not, so a rating can be changed from here too.
function RideRow({
  ride,
  open,
  onToggle,
  onRated,
}: {
  ride: RideToRate
  open: boolean
  onToggle: () => void
  onRated: (rideId: string, userId: string) => void
}) {
  const peopleId = useId()

  return (
    <li className="rounded-3xl bg-white ring-1 ring-black/10">
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold tracking-tight">{formatDeparture(ride.departureTime)}</p>
          <p className="mt-0.5 text-sm text-subtle">
            {ride.driverName ? `Driven by ${ride.driverName}` : 'You drove'} · {leftToRate(ride.people.length)} ·{' '}
            <Link to={`/rides/${ride.rideId}`} className="font-medium text-ink underline-offset-4 hover:underline">
              View ride
            </Link>
          </p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={peopleId}
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-ink transition-colors duration-300 hover:bg-mist"
        >
          {open ? 'Close' : 'Open'}
          <Icon className={`h-4 w-4 transition-transform duration-300 ${open ? '-rotate-90' : 'rotate-90'}`}>
            {icons.chevron}
          </Icon>
        </button>
      </div>

      {open && (
        <div id={peopleId} className="border-t border-black/5 p-4 sm:p-5">
          <RateOnRide
            rideId={ride.rideId}
            emptyMessage="There's no one on this ride to rate anymore."
            onSaved={(rating) => onRated(rating.ride_id, rating.ratee_id)}
          />
        </div>
      )}
    </li>
  )
}

// /ratings, from the profile menu: rides that have left with someone the user hasn't rated yet,
// newest first. A ride leaves the list once everyone on it is rated and it's closed.
export default function RatingsPage() {
  const { rides, loading, error, markRated } = usePendingRatings()
  // The open ride is kept even after its last person is rated, so it doesn't vanish mid-click.
  const [openRide, setOpenRide] = useState<RideToRate | null>(null)

  const openIsListed = openRide !== null && rides.some((ride) => ride.rideId === openRide.rideId)
  const shown =
    openRide && !openIsListed
      ? [...rides, { ...openRide, people: [] }].sort((a, b) => b.departureTime.localeCompare(a.departureTime))
      : rides

  return (
    <div className="min-h-svh bg-white text-ink">
      <DashboardNavbar />

      <main className="mx-auto max-w-2xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
        <h1 className={`text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.05] ${headingClass}`}>
          Rate your <em className="text-subtle">rides.</em>
        </h1>
        <p className="mt-3 text-lg text-subtle">Rides that have left with someone you haven't rated yet. Newest first.</p>

        {loading ? (
          <ul className="mt-10 space-y-3" aria-label="Loading rides to rate">
            {[0, 1].map((key) => (
              <li key={key} className="h-[88px] animate-pulse rounded-3xl bg-mist" />
            ))}
          </ul>
        ) : error ? (
          <p role="alert" className={`${errorNotice} mt-10`}>
            {error}
          </p>
        ) : shown.length > 0 ? (
          <ul className="mt-10 space-y-3">
            {shown.map((ride) => (
              <RideRow
                key={ride.rideId}
                ride={ride}
                open={openRide?.rideId === ride.rideId}
                onToggle={() => setOpenRide((current) => (current?.rideId === ride.rideId ? null : ride))}
                onRated={markRated}
              />
            ))}
          </ul>
        ) : (
          <p role="status" className="mt-10 rounded-3xl bg-mist px-6 py-12 text-center text-[15px] text-subtle">
            You're all caught up. After a ride leaves, it shows up here until you've rated everyone on it.
          </p>
        )}
      </main>
    </div>
  )
}
