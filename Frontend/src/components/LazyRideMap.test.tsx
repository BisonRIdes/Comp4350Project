import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Ride } from './RideCard'
import { LazyRideMap } from './LazyRideMap'

// The real map is tested in RideMap.test.tsx. Here only the lazy loading matters.
vi.mock('./RideMap', () => ({
  RideMap: ({ rides, highlightedId }: { rides: Ride[]; highlightedId?: string | null }) => (
    <p>
      Map of {rides.length} rides, highlighted {highlightedId ?? 'none'}
    </p>
  ),
}))

const ride: Ride = { id: 'r1', driverId: 'u2', departure: '2026-12-08T13:30:00Z', seatsLeft: 2, origin: [-97.2, 49.9] }

describe('LazyRideMap', () => {
  it('shows a grey placeholder until the map code has loaded', async () => {
    const { container } = render(<LazyRideMap rides={[ride]} />)
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument()
    expect(screen.queryByText(/Map of/)).not.toBeInTheDocument()

    expect(await screen.findByText('Map of 1 rides, highlighted none')).toBeInTheDocument()
    expect(container.querySelector('.animate-pulse')).not.toBeInTheDocument()
  })

  it('passes every prop through to the map', async () => {
    render(<LazyRideMap rides={[ride, { ...ride, id: 'r2' }]} highlightedId="r2" />)
    expect(await screen.findByText('Map of 2 rides, highlighted r2')).toBeInTheDocument()
  })
})
