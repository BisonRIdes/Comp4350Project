import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { RatingRole } from '../lib/ratings'
import { Icon } from './Icon'
import { icons } from './icons'
import { RatingSummary } from './RatingSummary'

// A person's profile card over the current page: their name and how they've been rated.
// It's the browser's own <dialog>, so focus moves into it, Tab stays inside, Esc closes it, and
// focus goes back to the name afterwards. It's rendered at the end of <body>, so it can be opened
// from inside a sentence or a card. It's only in the page while open, so a closed card never
// repeats the person's name in the page.
function ProfileDialog({
  userId,
  username,
  role,
  onClose,
}: {
  userId: string
  username: string
  role?: RatingRole
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  // Open as soon as it's added to the page.
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  // Closing through the dialog itself lets the browser put focus back on the name; its close event
  // then removes the card from the page.
  const close = () => dialogRef.current?.close()

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Esc and close() both end here.
      onClose={onClose}
      // A click on the dimmed backdrop lands on the <dialog> itself; clicks on the card land on its children.
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      className="m-auto max-h-[min(44rem,calc(100svh-2rem))] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-3xl bg-white p-0 text-ink shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div className="p-6 sm:p-7">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-mist font-serif text-lg font-semibold">
            {username.charAt(0).toUpperCase()}
          </span>
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">
            {username}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-subtle transition-colors duration-300 hover:bg-mist hover:text-ink"
          >
            <Icon className="h-5 w-5">{icons.close}</Icon>
          </button>
        </div>

        {/* Only loads once opened, so a page full of names costs nothing until one is clicked. */}
        <RatingSummary userId={userId} role={role} title="Ratings" className="mt-7" />
      </div>
    </dialog>,
    document.body,
  )
}

// A person's name that opens their profile card when clicked. `role` is the part they play where
// the name is shown ('driver' after "Driven by"), so the card shows the comments that matter there.
export function ProfileName({ userId, username, role }: { userId: string; username: string; role?: RatingRole }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        // Takes its weight and size from the text around it, e.g. bold in a card's heading.
        className="cursor-pointer text-ink underline decoration-black/25 underline-offset-4 transition-colors duration-300 hover:decoration-ink"
      >
        {username}
      </button>
      {open && <ProfileDialog userId={userId} username={username} role={role} onClose={() => setOpen(false)} />}
    </>
  )
}
