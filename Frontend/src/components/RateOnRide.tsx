import { useId, useState, type ReactNode } from 'react'
import { usePeopleToRate } from '../hooks/usePeopleToRate'
import { useUpdates } from '../hooks/useUpdates'
import type { RateablePerson, Rating } from '../lib/ratings'
import { errorNotice } from '../styles'
import { ProfileName } from './ProfileDialog'
import { RatingForm } from './RatingForm'
import { StarRow } from './StarDisplay'

// Smaller versions of primaryButton and secondaryButton, to fit in a row.
const rateButton =
  'inline-flex shrink-0 items-center justify-center rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white transition duration-300 ease-smooth hover:bg-black active:scale-[0.97]'
const editButton =
  'inline-flex shrink-0 items-center justify-center rounded-full px-5 py-2.5 text-sm font-medium text-ink ring-1 ring-black/15 transition duration-300 ease-smooth hover:ring-black/40 active:scale-[0.97]'

const roleNames = { driver: 'Driver', rider: 'Rider' } as const

// One person: who they are, how the user rated them (or Rate), and the form when it's open.
function PersonRow({
  rideId,
  person,
  open,
  onToggle,
  onSaved,
}: {
  rideId: string
  person: RateablePerson
  open: boolean
  onToggle: () => void
  onSaved: (rating: Rating) => void
}) {
  const formId = useId()
  const rating = person.my_rating

  return (
    <li className="border-t border-black/5 px-4 py-4 first:border-t-0 sm:px-5">
      <div className="flex items-center gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist font-serif text-[17px] font-semibold text-ink">
          {person.username.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          {/* The name opens their card, with comments from the role they have on this ride. */}
          <p className="text-base font-semibold">
            <ProfileName userId={person.user_id} username={person.username} role={person.role} />
          </p>
          {rating ? (
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-subtle">
              <span className="shrink-0">You rated</span>
              <StarRow stars={rating.stars} />
              {rating.comment && <span className="truncate">· “{rating.comment}”</span>}
            </p>
          ) : (
            <p className="mt-0.5 text-[13px] text-subtle">{roleNames[person.role]} · not rated yet</p>
          )}
        </div>
        {!open && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={false}
            aria-controls={formId}
            // Says who, e.g. "Rate Amy", since a list can have several Rate buttons. Set here
            // rather than as hidden text, so every screen reader keeps the space before the name.
            aria-label={`${rating ? 'Edit' : 'Rate'} ${person.username}`}
            className={rating ? editButton : rateButton}
          >
            {rating ? 'Edit' : 'Rate'}
          </button>
        )}
      </div>

      {open && (
        <div id={formId} className="mt-4 border-t border-black/5 pt-4">
          <RatingForm
            rideId={rideId}
            userId={person.user_id}
            username={person.username}
            initial={rating}
            onSaved={onSaved}
            onCancel={onToggle}
          />
        </div>
      )}
    </li>
  )
}

// Everyone the user can rate on one ride: the driver sees each rider; a rider sees the driver
// and the other riders.
// Only one form is open at a time. Pages show this only to people on the ride.
// className places the section on the page, e.g. its top margin.
// onSaved lets the page react to a save too, e.g. take that person off a list of reminders.
export function RateOnRide({
  rideId,
  title,
  description,
  emptyMessage,
  className = '',
  onSaved,
}: {
  rideId: string
  title?: string
  description?: string
  emptyMessage: string
  className?: string
  onSaved?: (rating: Rating) => void
}) {
  const { people, loading, error, replaceRating } = usePeopleToRate(rideId)
  // Re-checks the "people to rate" badge right after a save instead of waiting for the next poll.
  const { refresh } = useUpdates()
  const [openId, setOpenId] = useState<string | null>(null)

  let body: ReactNode
  if (loading) {
    body = <div aria-label="Loading people to rate" className="h-[76px] animate-pulse rounded-3xl bg-mist" />
  } else if (error) {
    body = (
      <p role="alert" className={errorNotice}>
        {error}
      </p>
    )
  } else if (people.length === 0) {
    body = (
      <p role="status" className="rounded-3xl bg-mist px-6 py-8 text-center text-[15px] text-subtle">
        {emptyMessage}
      </p>
    )
  } else {
    body = (
      <ul className="rounded-3xl bg-white ring-1 ring-black/10">
        {people.map((person) => (
          <PersonRow
            key={person.user_id}
            rideId={rideId}
            person={person}
            open={openId === person.user_id}
            onToggle={() => setOpenId((current) => (current === person.user_id ? null : person.user_id))}
            onSaved={(rating) => {
              replaceRating(rating)
              setOpenId(null)
              onSaved?.(rating)
              void refresh()
            }}
          />
        ))}
      </ul>
    )
  }

  return (
    <section className={className}>
      {title && <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>}
      {description && <p className="mt-1.5 text-[15px] text-subtle">{description}</p>}
      <div className={title || description ? 'mt-5' : ''}>{body}</div>
    </section>
  )
}
