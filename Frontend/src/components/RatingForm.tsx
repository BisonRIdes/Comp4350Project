import { useId, useState } from 'react'
import { ApiError } from '../lib/api'
import { RATING_COMMENT_LENGTH, saveRating, type Rating } from '../lib/ratings'
import { errorNotice, inputClass, primaryButton, secondaryButton } from '../styles'
import { StarPicker } from './StarPicker'

// What to tell the user when saving fails, by HTTP status.
const saveErrors: Record<number, string> = {
  400: "You can't rate yourself.",
  // Not on the ride: never accepted, or they (or this rider) cancelled.
  403: 'You can only rate people on your ride.',
  404: 'This ride no longer exists.',
  // The same rating was created from another tab at the same moment.
  409: 'This rating was just saved somewhere else. Try again.',
  422: `Pick 1 to 5 stars and keep the comment under ${RATING_COMMENT_LENGTH} characters.`,
}
const fallbackError = 'Something went wrong. Try again.'

// Stars, an optional comment and Save, for rating one person on one ride. Pass `initial` to edit
// a rating already given; saving sends the whole rating again, so an emptied comment is removed.
export function RatingForm({
  rideId,
  userId,
  username,
  initial = null,
  onSaved,
  onCancel,
}: {
  rideId: string
  userId: string
  username: string
  initial?: Rating | null
  onSaved: (rating: Rating) => void
  onCancel?: () => void
}) {
  const commentId = useId()
  const [stars, setStars] = useState(initial?.stars ?? 0)
  const [comment, setComment] = useState(initial?.comment ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (stars === 0) return
    setSaving(true)
    setError('')
    try {
      onSaved(await saveRating(rideId, userId, stars, comment))
    } catch (caught) {
      setError(caught instanceof ApiError ? (saveErrors[caught.status] ?? fallbackError) : fallbackError)
    } finally {
      setSaving(false)
    }
  }

  const atLimit = comment.length >= RATING_COMMENT_LENGTH

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      className="space-y-4"
    >
      <StarPicker value={stars} onChange={setStars} legend={`Your rating of ${username}`} disabled={saving} />

      <div>
        <label htmlFor={commentId} className="mb-2 block text-sm font-medium text-ink">
          Comment <span className="font-normal text-subtle">(optional)</span>
        </label>
        <textarea
          id={commentId}
          rows={3}
          maxLength={RATING_COMMENT_LENGTH}
          value={comment}
          disabled={saving}
          onChange={(event) => setComment(event.target.value)}
          className={`${inputClass} resize-y disabled:opacity-60`}
        />
        <p className={`mt-1.5 text-right text-xs ${atLimit ? 'font-semibold text-danger' : 'text-subtle'}`}>
          {comment.length}/{RATING_COMMENT_LENGTH}
        </p>
      </div>

      {error && (
        <p role="alert" className={errorNotice}>
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {stars === 0 && <p className="mr-auto text-[13px] text-subtle">Pick 1 to 5 stars to save.</p>}
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={saving} className={`${secondaryButton} disabled:opacity-60`}>
            Cancel
          </button>
        )}
        <button type="submit" disabled={stars === 0 || saving} className={`${primaryButton} disabled:opacity-40`}>
          {saving ? 'Saving…' : 'Save rating'}
        </button>
      </div>
    </form>
  )
}
