import { useId, useState } from 'react'
import { MAX_STARS } from '../lib/ratings'
import { Icon } from './Icon'
import { icons } from './icons'

const choices = Array.from({ length: MAX_STARS }, (_, index) => index + 1)

// Five stars to pick a rating from; 0 means nothing picked yet. They're real radio buttons, so
// Tab reaches the group, the arrow keys change it, and screen readers read "3 stars".
// Hovering previews a rating before it's clicked.
export function StarPicker({
  value,
  onChange,
  legend,
  disabled = false,
}: {
  value: number
  onChange: (stars: number) => void
  legend: string
  disabled?: boolean
}) {
  const name = useId()
  const [hovered, setHovered] = useState(0)
  const shown = disabled ? value : hovered || value

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-2 block text-sm font-medium text-ink">{legend}</legend>
      <div className="flex items-center" onMouseLeave={() => setHovered(0)}>
        {choices.map((stars) => (
          <label
            key={stars}
            onMouseEnter={() => setHovered(stars)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full has-[:disabled]:cursor-default has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink"
          >
            <input
              type="radio"
              name={name}
              value={stars}
              checked={value === stars}
              onChange={() => onChange(stars)}
              className="sr-only"
            />
            <span className="sr-only">{stars === 1 ? '1 star' : `${stars} stars`}</span>
            <Icon className={`h-8 w-8 transition-colors duration-200 ${stars <= shown ? 'fill-current text-ink' : 'text-neutral-500'}`}>
              {icons.star}
            </Icon>
          </label>
        ))}
        {value > 0 && (
          <span aria-hidden="true" className="ml-2 text-sm text-subtle">
            {value} of {MAX_STARS} stars
          </span>
        )}
      </div>
    </fieldset>
  )
}
