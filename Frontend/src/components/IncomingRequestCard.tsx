import { Link } from 'react-router'
import { usePlaceName } from '../hooks/usePlaceName'
import { useRespondToRequest } from '../hooks/useRespondToRequest'
import { useUserRating } from '../hooks/useUserRating'
import type { RideRequestDetails } from '../lib/rideRequests'
import { DESTINATION, formatDeparture } from '../lib/rides'
import { errorNotice, primaryButton, secondaryButton } from '../styles'
import { Icon } from './Icon'
import { icons } from './icons'
import { ProfileName } from './ProfileDialog'
import { StarAverage } from './StarDisplay'

// One rider asking to join one of the driver's rides, with Accept and Decline. The rider's rating
// as a rider helps the driver decide; their name opens their card with comments as a rider.
export function IncomingRequestCard({ request }: { request: RideRequestDetails }) {
  const { accept, decline, busy, error } = useRespondToRequest(request.id)
  const from = usePlaceName(request.origin_point.coordinates)
  const route = from ? `${from} → ${DESTINATION}` : DESTINATION
  // Left out while loading or if it fails; the card works the same without it.
  const { rating } = useUserRating(request.rider_id, 'rider')

  return (
    <article className="rounded-3xl bg-white p-4 ring-1 ring-black/10 sm:p-5">
      <div className="flex gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-mist font-serif text-lg font-semibold text-ink">
          {request.rider_username.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 text-[17px] tracking-tight">
            <span className="font-semibold">
              <ProfileName userId={request.rider_id} username={request.rider_username} role="rider" />
            </span>
            {rating && <StarAverage average={rating.as_rider.average} count={rating.as_rider.count} />}
            <span className="text-subtle">wants to join your ride</span>
          </p>
          <p className="mt-0.5 truncate text-sm text-subtle">{route}</p>
          <p className="mt-0.5 text-sm text-subtle">
            {formatDeparture(request.departure_time)} ·{' '}
            <Link
              to={`/rides/${request.ride_id}?request=${encodeURIComponent(request.id)}`}
              state={{ from: 'notifications', request }}
              className="font-medium text-ink underline-offset-4 hover:underline"
            >
              Preview ride
            </Link>
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-3 sm:justify-end">
        <button
          type="button"
          onClick={decline}
          disabled={busy !== null}
          className={`${secondaryButton} flex-1 disabled:opacity-60 sm:flex-none`}
        >
          {busy === 'decline' ? 'Declining…' : 'Decline'}
        </button>
        <button
          type="button"
          onClick={accept}
          disabled={busy !== null}
          className={`${primaryButton} flex-1 disabled:opacity-60 sm:flex-none`}
        >
          {busy === 'accept' ? 'Accepting…' : 'Accept'}
          <Icon className="h-4 w-4">{icons.check}</Icon>
        </button>
      </div>

      {error && (
        <p role="alert" className={`${errorNotice} mt-4`}>
          {error}
        </p>
      )}
    </article>
  )
}
