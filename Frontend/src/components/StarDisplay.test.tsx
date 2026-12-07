import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StarAverage, StarRow } from './StarDisplay'

const filled = (container: HTMLElement) => container.querySelectorAll('svg.fill-current').length
const empty = (container: HTMLElement) => container.querySelectorAll('svg:not(.fill-current)').length

describe('StarAverage', () => {
  it('shows the average and how many ratings it is from', () => {
    render(<StarAverage average={4.567} count={12} />)
    expect(screen.getByText('4.6')).toBeInTheDocument()
    expect(screen.getByText('(12)')).toBeInTheDocument()
    expect(screen.getByText('Rated 4.6 out of 5 from 12 ratings')).toBeInTheDocument()
  })

  it('says "rating" for one', () => {
    render(<StarAverage average={5} count={1} />)
    expect(screen.getByText('Rated 5.0 out of 5 from 1 rating')).toBeInTheDocument()
  })

  it.each([
    ['no average', null, 0],
    ['an undefined average', undefined, 0],
    ['no ratings counted', 4, 0],
  ])('shows "New" with %s', (_, average, count) => {
    const { container } = render(<StarAverage average={average} count={count} />)
    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.getByText('No ratings yet')).toBeInTheDocument()
    expect(filled(container)).toBe(0)
  })
})

describe('StarRow', () => {
  it.each([
    [5, 5, 0],
    [3, 3, 2],
    [0, 0, 5],
  ])('fills %i of five stars', (stars, full, blank) => {
    const { container } = render(<StarRow stars={stars} />)
    expect(screen.getByText(`${stars} of 5 stars`)).toBeInTheDocument()
    expect(filled(container)).toBe(full)
    expect(empty(container)).toBe(blank)
  })
})
