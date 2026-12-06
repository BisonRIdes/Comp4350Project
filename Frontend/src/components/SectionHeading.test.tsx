import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SectionHeading } from './SectionHeading'

describe('SectionHeading', () => {
  it('shows the eyebrow, heading and text', () => {
    render(<SectionHeading eyebrow="Features" title="Everything you need." text="Made for students." />)
    expect(screen.getByText('Features')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Everything you need.' })).toBeInTheDocument()
    expect(screen.getByText('Made for students.')).toBeInTheDocument()
  })

  it('leaves out the text when there is none', () => {
    const { container } = render(<SectionHeading eyebrow="Features" title="Everything you need." />)
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })
})
