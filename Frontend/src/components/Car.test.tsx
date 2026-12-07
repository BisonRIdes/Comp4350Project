import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Car, CarScene } from './Car'

// These are decorative SVGs hidden from screen readers, so there is no role or text to query by.
const passengers = (car: Element) => car.querySelectorAll('g[clip-path] circle').length

describe('Car', () => {
  it('draws one passenger by default, hidden from screen readers', () => {
    const { container } = render(<Car />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(passengers(svg)).toBe(1)
  })

  it('draws up to three passengers', () => {
    const { container } = render(
      <>
        <Car passengers={0} />
        <Car passengers={3} />
        <Car passengers={9} />
      </>,
    )
    expect([...container.querySelectorAll('svg')].map(passengers)).toEqual([0, 3, 3])
  })

  it('uses the colours of its tone', () => {
    const { container } = render(<Car tone="black" />)
    expect(container.querySelector('stop')).toHaveAttribute('stop-color', '#5c5c60')
  })

  it('passes size and position through', () => {
    const { container } = render(<Car width={300} x={10} className="w-full" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '300')
    expect(svg).toHaveAttribute('x', '10')
    expect(svg).toHaveClass('w-full')
  })

  it('gives each car its own gradient ids', () => {
    const { container } = render(
      <>
        <Car tone="white" />
        <Car tone="black" />
      </>,
    )
    const ids = [...container.querySelectorAll('linearGradient')].map((gradient) => gradient.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('CarScene', () => {
  it('parks each car on the road at its size', () => {
    const { container } = render(
      <CarScene
        cars={[
          { tone: 'white', passengers: 2, x: 100, width: 380 },
          { tone: 'silver', passengers: 1, x: 600, width: 190 },
        ]}
        skyTop="#f5f5f7"
        className="scene"
      />,
    )
    const scene = container.querySelector('svg')!
    expect(scene).toHaveClass('scene')
    expect(scene.querySelector('stop')).toHaveAttribute('stop-color', '#f5f5f7')

    const cars = [...scene.querySelectorAll('svg')]
    expect(cars.map((car) => [car.getAttribute('x'), car.getAttribute('y'), car.getAttribute('width'), car.getAttribute('height')])).toEqual([
      ['100', '357', '380', '134'],
      ['600', '417.5', '190', '67'],
    ])
    expect(cars.map(passengers)).toEqual([2, 1])
  })
})
