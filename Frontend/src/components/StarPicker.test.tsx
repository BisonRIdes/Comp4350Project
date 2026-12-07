import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { StarPicker } from './StarPicker'

// Keeps the picked value, like a form would, and reports each change.
function Picker({ start = 0, onChange = vi.fn(), disabled }: { start?: number; onChange?: (stars: number) => void; disabled?: boolean }) {
  const [value, setValue] = useState(start)
  return (
    <StarPicker
      value={value}
      legend="Your rating of sam"
      disabled={disabled}
      onChange={(stars) => {
        setValue(stars)
        onChange(stars)
      }}
    />
  )
}

const filled = () => document.querySelectorAll('svg.fill-current').length

describe('StarPicker', () => {
  it('offers 1 to 5 stars with nothing picked', () => {
    render(<Picker />)
    const group = screen.getByRole('group', { name: 'Your rating of sam' })
    expect(group).toBeInTheDocument()
    expect(screen.getAllByRole('radio').map((radio) => radio.parentElement!.textContent)).toEqual([
      '1 star',
      '2 stars',
      '3 stars',
      '4 stars',
      '5 stars',
    ])
    expect(screen.getAllByRole('radio').every((radio) => !(radio as HTMLInputElement).checked)).toBe(true)
    expect(screen.queryByText(/of 5 stars/)).not.toBeInTheDocument()
  })

  it('shows the current value', () => {
    render(<Picker start={3} />)
    expect(screen.getByRole('radio', { name: '3 stars' })).toBeChecked()
    expect(screen.getByText('3 of 5 stars')).toBeInTheDocument()
    expect(filled()).toBe(3)
  })

  it('picks a rating with a click', async () => {
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    expect(onChange).toHaveBeenCalledWith(4)
    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked()
  })

  it('changes the rating with the arrow keys', async () => {
    const onChange = vi.fn()
    render(<Picker start={2} onChange={onChange} />)
    await userEvent.tab()
    expect(screen.getByRole('radio', { name: '2 stars' })).toHaveFocus()

    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith(3)
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith(1)
    expect(screen.getByRole('radio', { name: '1 star' })).toBeChecked()
  })

  it('previews a rating on hover and goes back after', async () => {
    render(<Picker start={1} />)
    await userEvent.hover(screen.getByText('4 stars'))
    expect(filled()).toBe(4)
    await userEvent.unhover(screen.getByText('4 stars'))
    expect(filled()).toBe(1)
  })

  it('can be turned off, and then ignores hover', async () => {
    const onChange = vi.fn()
    render(<Picker start={2} disabled onChange={onChange} />)
    expect(screen.getByRole('group')).toBeDisabled()
    await userEvent.hover(screen.getByText('5 stars'))
    expect(filled()).toBe(2)
    await userEvent.click(screen.getByRole('radio', { name: '5 stars' }))
    expect(onChange).not.toHaveBeenCalled()
  })
})
