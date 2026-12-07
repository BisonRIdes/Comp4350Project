import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { Icon } from './Icon'
import { icons } from './icons'
import { getUser, logout } from '../lib/auth'
import { useUpdates } from '../hooks/useUpdates'

const appLinks = [
  { to: '/post-ride', label: 'Post Ride' },
  { to: '/dashboard', label: 'Find Ride' },
  { to: '/notifications', label: 'Notifications' },
  { to: '/messages', label: 'Messages' },
]

// Navbar for logged-in pages: logo, app links, and a profile menu.
export function DashboardNavbar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const user = getUser()
  // Shown on the Notifications link from any page: requests waiting on the driver, plus answers
  // the rider hasn't read.
  const { pendingRequests, unreadDecisions, ratingsToRate } = useUpdates()
  const notificationCount = pendingRequests.length + unreadDecisions.length
  // People to rate from rides that have left. Shown in ink, not red: it can wait, unlike requests.
  const toRateLabel = `${ratingsToRate} ${ratingsToRate === 1 ? 'person' : 'people'} to rate`

  // Close the profile menu on an outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return
    const onClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  function signOut() {
    logout()
    setMenuOpen(false)
    navigate('/login')
  }

  return (
    <header className="sticky top-0 z-20 border-b border-black/5 bg-white/75 backdrop-blur-xl backdrop-saturate-150">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/dashboard" className="shrink-0 font-serif text-2xl font-semibold tracking-tight text-ink">
          BisonRides
        </Link>

        <div className="flex min-w-0 items-center gap-1 sm:gap-6">
          <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-[13px] sm:gap-2">
            {appLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-full px-3 py-1.5 transition-colors duration-300 ${
                    isActive ? 'bg-mist font-medium text-ink' : 'text-subtle hover:text-ink'
                  }`
                }
              >
                {link.label}
                {link.to === '/notifications' && notificationCount > 0 && (
                  <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-semibold text-white">
                    {notificationCount}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </NavLink>
            ))}
          </div>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={ratingsToRate > 0 ? `Account menu, ${toRateLabel}` : 'Account menu'}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-mist text-ink ring-1 ring-black/10 transition duration-300 ease-smooth hover:ring-black/30"
            >
              <Icon className="h-[18px] w-[18px]">{icons.user}</Icon>
              {ratingsToRate > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-semibold text-white ring-2 ring-white"
                >
                  {ratingsToRate}
                </span>
              )}
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-52 overflow-hidden rounded-2xl bg-white p-1.5 text-sm shadow-[0_24px_60px_-20px_rgba(0,0,0,0.25)] ring-1 ring-black/10"
              >
                {user && (
                  <div className="mb-1 border-b border-black/5 px-3 pb-2.5 pt-2">
                    <p className="text-xs text-subtle">Signed in as</p>
                    <p className="truncate font-medium text-ink">{user.username}</p>
                  </div>
                )}
                <Link
                  to="/profile"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-xl px-3 py-2 text-ink transition-colors duration-300 hover:bg-mist"
                >
                  Profile
                </Link>
                <Link
                  to="/history"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-xl px-3 py-2 text-ink transition-colors duration-300 hover:bg-mist"
                >
                  Request history
                </Link>
                <Link
                  to="/ratings"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-ink transition-colors duration-300 hover:bg-mist"
                >
                  Rate your rides
                  {ratingsToRate > 0 && (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-semibold text-white">
                      {ratingsToRate}
                      <span className="sr-only"> {ratingsToRate === 1 ? 'person' : 'people'} to rate</span>
                    </span>
                  )}
                </Link>
                {user?.is_driver && (
                  <Link
                    to="/payouts"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-2 text-ink transition-colors duration-300 hover:bg-mist"
                  >
                    Payouts
                  </Link>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={signOut}
                  className="block w-full rounded-xl px-3 py-2 text-left text-ink transition-colors duration-300 hover:bg-mist"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>
    </header>
  )
}
