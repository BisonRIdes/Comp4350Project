import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, useLocation, useParams } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { jsonResponse, mockFetch, signIn } from './test/utils'

// Every page is a stub that names itself, so this only tests routing. The home stub has a link, to
// check the scroll reset on navigation.
const { pageStub } = vi.hoisted(() => ({
  pageStub: (name: string) => ({
    default: function Page() {
      const params = useParams()
      const location = useLocation()
      const from = (location.state as { from?: string } | null)?.from
      return (
        <div>
          <p>
            {name} page{Object.values(params).length ? ` for ${Object.values(params).join(',')}` : ''}
            {from ? `, from ${from}` : ''}
          </p>
          <Link to="/verify">Go to verify</Link>
        </div>
      )
    },
  }),
}))

vi.mock('./pages/HomePage', () => pageStub('Home'))
vi.mock('./pages/LoginPage', () => pageStub('Login'))
vi.mock('./pages/SignupPage', () => pageStub('Signup'))
vi.mock('./pages/VerifyPage', () => pageStub('Verify'))
vi.mock('./pages/DashboardPage', () => pageStub('Dashboard'))
vi.mock('./pages/PostRidePage', () => pageStub('Post ride'))
vi.mock('./pages/RideDetailsPage', () => pageStub('Ride details'))
vi.mock('./pages/EditRidePage', () => pageStub('Edit ride'))
vi.mock('./pages/NotificationsPage', () => pageStub('Notifications'))
vi.mock('./pages/ProfilePage', () => pageStub('Profile'))
vi.mock('./pages/HistoryPage', () => pageStub('History'))
vi.mock('./pages/MessagesPage', () => pageStub('Messages'))
vi.mock('./pages/PaymentPage', () => pageStub('Payment'))

const scrollTo = vi.fn()

async function renderAt(path: string) {
  window.history.pushState({}, '', path)
  render(<App />)
  // Let UpdatesProvider's first check finish.
  await act(async () => {})
}

beforeEach(() => {
  scrollTo.mockReset()
  vi.stubGlobal('scrollTo', scrollTo)
  mockFetch({ 'GET /api/updates': jsonResponse(200, { pending_requests: [], request_updates: [] }) })
})

describe('App', () => {
  it.each([
    ['/', 'Home page'],
    ['/login', 'Login page'],
    ['/signup', 'Signup page'],
    ['/verify?token=abc', 'Verify page'],
  ])('shows public page %s to a visitor', async (path, text) => {
    await renderAt(path)
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it.each([
    ['/dashboard', 'Dashboard page'],
    ['/post-ride', 'Post ride page'],
    ['/rides/r1', 'Ride details page for r1'],
    ['/rides/r1/edit', 'Edit ride page for r1'],
    ['/notifications', 'Notifications page'],
    ['/profile', 'Profile page'],
    ['/history', 'History page'],
    ['/messages', 'Messages page'],
    ['/messages/c1', 'Messages page for c1'],
    ['/requests/q1/pay', 'Payment page for q1'],
  ])('shows %s to a signed-in user', async (path, text) => {
    signIn()
    await renderAt(path)
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it.each(['/dashboard', '/rides/r1/edit', '/messages/c1', '/requests/q1/pay'])(
    'sends a visitor from %s to log in, remembering the page',
    async (path) => {
      await renderAt(path)
      expect(screen.getByText(`Login page, from ${path}`)).toBeInTheDocument()
      expect(window.location.pathname).toBe('/login')
    },
  )

  it.each(['/login', '/signup'])('sends a signed-in user from %s to the dashboard', async (path) => {
    signIn()
    await renderAt(path)
    expect(screen.getByText('Dashboard page')).toBeInTheDocument()
  })

  it('checks for updates only once someone is signed in', async () => {
    await renderAt('/')
    expect(fetch).not.toHaveBeenCalled()

    signIn()
    await renderAt('/dashboard')
    expect(fetch).toHaveBeenCalledWith('/api/updates', expect.anything())
  })

  it('scrolls to the top on every new page', async () => {
    await renderAt('/')
    expect(scrollTo).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getAllByRole('link', { name: 'Go to verify' })[0])

    expect(screen.getByText('Verify page')).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledTimes(2)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' })
  })
})
