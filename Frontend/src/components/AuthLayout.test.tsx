import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthLayout } from './AuthLayout'

describe('AuthLayout', () => {
  it('shows the form, its text and the side panel', () => {
    render(
      <MemoryRouter>
        <AuthLayout
          title="Welcome back."
          subtitle="Log in to find a ride."
          footer={<a href="/signup">Create an account</a>}
          panelTitle="Share the ride."
          panelText="Students driving to campus."
          panelCars={[{ tone: 'white', passengers: 1, x: 400, width: 300 }]}
        >
          <button type="submit">Log in</button>
        </AuthLayout>
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'BisonRides' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back.' })).toBeInTheDocument()
    expect(screen.getByText('Log in to find a ride.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create an account' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Share the ride.' })).toBeInTheDocument()
    expect(screen.getByText('Students driving to campus.')).toBeInTheDocument()
  })
})
