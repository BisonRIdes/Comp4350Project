import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RideCard, type Ride } from './RideCard'

// Local time, so the date shown is the same in any time zone.
const ride: Ride = { id: 'r1', driverId: 'u2', departure: '2026-11-04T15:43', seatsLeft: 3 }

const rideButton = () => screen.getByRole('button')

describe('RideCard', () => {
  it('shows the basics when only required fields are known', () => {
    render(<RideCard ride={ride} />)
    expect(rideButton()).toHaveTextContent('D') // the placeholder driver's initial
    expect(screen.getByText('Driver')).toBeInTheDocument()
    expect(screen.getByText('Ride on Wed, Nov 4')).toBeInTheDocument()
    expect(screen.getByText(/^Wed, Nov 4 · 3:43\sp\.m\.$/)).toBeInTheDocument()
    expect(screen.getByText('3 seats left')).toBeInTheDocument()
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument()
    expect(screen.queryByText('Your ride · tap to edit')).not.toBeInTheDocument()
  })

  it('shows the driver, route, rating, car and price when known', () => {
    render(
      <RideCard
        ride={{ ...ride, driver: 'bison', from: 'Pembina & Bishop', to: 'University of Manitoba', rating: 4.25, ratingCount: 12, car: 'Grey Civic', price: 5, seatsLeft: 1 }}
      />,
    )
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(screen.getByText('bison')).toBeInTheDocument()
    expect(screen.getByText('Pembina & Bishop → University of Manitoba')).toBeInTheDocument()
    expect(screen.getByText('4.3')).toBeInTheDocument()
    expect(screen.getByText('(12)')).toBeInTheDocument()
    expect(screen.getAllByText('Grey Civic')).toHaveLength(2) // one line for phones, one column for wider screens
    expect(screen.getByText('$5.00')).toBeInTheDocument()
    expect(screen.getByText('1 seat left')).toBeInTheDocument()
  })

  it('says when the ride is full', () => {
    render(<RideCard ride={{ ...ride, seatsLeft: 0 }} />)
    expect(screen.getByText('Full')).toBeInTheDocument()
  })

  it("marks the driver's own ride", () => {
    render(<RideCard ride={ride} isOwn />)
    expect(screen.getByText('Your ride · tap to edit')).toBeInTheDocument()
  })

  it('runs onClick when the ride is clicked', async () => {
    const onClick = vi.fn()
    render(<RideCard ride={ride} onClick={onClick} />)
    await userEvent.click(rideButton())
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows a footer under the ride, outside its button', () => {
    render(<RideCard ride={ride} footer={<button type="button">Cancel seat</button>} />)
    const footerButton = screen.getByRole('button', { name: 'Cancel seat' })
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.getAllByRole('button')[0]).not.toContainElement(footerButton)
  })

  it('outlines the card in its map colour when highlighted', () => {
    const { container } = render(<RideCard ride={ride} highlighted color="rgb(255, 0, 0)" />)
    expect(container.firstChild).toHaveStyle({ boxShadow: '0 0 0 2px rgb(255, 0, 0)' })
  })

  it('outlines the card in ink when highlighted without a colour', () => {
    const { container } = render(<RideCard ride={ride} highlighted compact />)
    expect(container.firstChild).toHaveClass('ring-2', 'ring-ink')
  })
})
