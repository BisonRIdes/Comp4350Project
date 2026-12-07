import { Link } from 'react-router'
import { getUser } from '../lib/auth'

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p>The page you're looking for doesn't exist.</p>
      <Link to={getUser() ? '/dashboard' : '/'} className="underline">
        {getUser() ? 'Back to dashboard' : 'Back to home'}
      </Link>
    </div>
  )
}