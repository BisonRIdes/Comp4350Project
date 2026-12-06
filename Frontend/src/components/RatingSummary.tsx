import { useUserRating } from '../hooks/useUserRating'
import { MAX_STARS, type RatingRole, type RatingStats } from '../lib/ratings'
import { errorNotice } from '../styles'
import { Icon } from './Icon'
import { icons } from './icons'
import { StarRow } from './StarDisplay'

// "Nov 28" for when a comment was last changed.
const commentDate = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' })

// One role's average, e.g. "★ 4.6 (12 ratings)", or "☆ New" before anyone has rated them in it.
function RoleAverage({ label, stats }: { label: string; stats: RatingStats }) {
  return (
    <div className="rounded-2xl bg-mist p-5">
      <p className="text-sm text-subtle">{label}</p>
      {stats.average !== null && stats.count > 0 ? (
        <p className="mt-1 flex items-center gap-2">
          <Icon className="h-5 w-5 fill-current text-ink">{icons.star}</Icon>
          <span className="text-2xl font-semibold tabular-nums">{stats.average.toFixed(1)}</span>
          <span className="sr-only"> out of {MAX_STARS}</span>
          <span className="text-sm text-subtle">
            ({stats.count} {stats.count === 1 ? 'rating' : 'ratings'})
          </span>
        </p>
      ) : (
        <p className="mt-1 flex items-center gap-2">
          <Icon className="h-5 w-5 text-subtle">{icons.star}</Icon>
          <span className="text-2xl font-semibold text-subtle">New</span>
          <span className="text-sm text-subtle">No ratings yet</span>
        </p>
      )}
    </div>
  )
}

// How a user has been rated: averages as a driver and as a rider, kept apart, then up to five of
// the newest comments. Without `role` they come from both roles, each labelled with its role (your
// own profile); with `role`, only that role's (e.g. 'driver' when deciding to ride with someone).
// Who wrote them isn't shown.
export function RatingSummary({
  userId,
  role,
  title = 'Your ratings',
  className = '',
}: {
  userId: string
  role?: RatingRole
  title?: string
  className?: string
}) {
  const { rating, loading, error } = useUserRating(userId, role)

  return (
    <section className={className}>
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>

      {loading ? (
        <div aria-label="Loading ratings" className="mt-5 h-[104px] animate-pulse rounded-3xl bg-mist" />
      ) : error || !rating ? (
        <p role="alert" className={`${errorNotice} mt-5`}>
          {error || "Couldn't load ratings. Try again later."}
        </p>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <RoleAverage label="As a driver" stats={rating.as_driver} />
            <RoleAverage label="As a rider" stats={rating.as_rider} />
          </div>

          <h3 className="mt-8 text-base font-semibold">Recent comments{role && ` as a ${role}`}</h3>
          {rating.recent_comments.length > 0 ? (
            <ul className="mt-3 divide-y divide-black/5 rounded-3xl bg-white ring-1 ring-black/10">
              {rating.recent_comments.map((item, index) => (
                <li key={index} className="px-5 py-4">
                  <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-subtle">
                    <StarRow stars={item.stars} />
                    <span>
                      {/* The heading already says the role when the comments are for one role. */}
                      {!role && `as a ${item.role} · `}
                      {commentDate.format(new Date(item.updated_at))}
                    </span>
                  </p>
                  <p className="mt-1.5 break-words text-[15px] text-ink">“{item.comment}”</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[15px] text-subtle">No comments{role && ` as a ${role}`} yet.</p>
          )}
        </>
      )}
    </section>
  )
}
