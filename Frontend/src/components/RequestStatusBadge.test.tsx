import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RequestStatusBadge } from './RequestStatusBadge'

describe('RequestStatusBadge', () => {
  it.each([
    ['pending', 'Pending'],
    ['accepted', 'Accepted'],
    ['declined', 'Declined'],
  ] as const)('shows %s as %s', (status, label) => {
    render(<RequestStatusBadge status={status} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })
})
