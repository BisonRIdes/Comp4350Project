import { MAX_STARS } from '../lib/ratings'
import { Icon } from './Icon'
import { icons } from './icons'

const starsLabel = (stars: number) => `${stars} of ${MAX_STARS} stars`

// An average like "★ 4.6 (12)", or "New" before anyone has rated them (average is null then).
export function StarAverage({ average, count }: { average: number | null | undefined; count: number }) {
  if (average == null || count === 0) {
    return <span className="rounded-full bg-mist px-2 py-0.5 text-[11px] font-medium text-ink">New</span>
  }
  const ratings = count === 1 ? 'rating' : 'ratings'
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Icon className="h-3 w-3 fill-current text-ink">{icons.star}</Icon>
      <span aria-hidden="true" className="font-semibold text-ink">
        {average.toFixed(1)}
      </span>
      <span aria-hidden="true" className="text-subtle">
        ({count})
      </span>
      <span className="sr-only">
        Rated {average.toFixed(1)} out of {MAX_STARS} from {count} {ratings}
      </span>
    </span>
  )
}

// One rating as a row of five stars, filled up to `stars`, e.g. next to "You rated".
export function StarRow({ stars }: { stars: number }) {
  return (
    <span className="inline-flex gap-px">
      {Array.from({ length: MAX_STARS }, (_, index) => (
        <Icon key={index} className={`h-[13px] w-[13px] ${index < stars ? 'fill-current text-ink' : 'text-neutral-500'}`}>
          {icons.star}
        </Icon>
      ))}
      <span className="sr-only">{starsLabel(stars)}</span>
    </span>
  )
}
