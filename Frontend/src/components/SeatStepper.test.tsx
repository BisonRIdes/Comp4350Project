import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SeatStepper } from './SeatStepper'

describe('SeatStepper', () => {
  it('adds and removes a seat', async () => {
    const onChange = vi.fn()
    render(<SeatStepper value={3} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add a seat' }))
    expect(onChange).toHaveBeenLastCalledWith(4)

    await userEvent.click(screen.getByRole('button', { name: 'Remove a seat' }))
    expect(onChange).toHaveBeenLastCalledWith(2)
  })

  it('disables remove at 1 seat and add at 8 seats', () => {
    const { rerender } = render(<SeatStepper value={1} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Remove a seat' })).toBeDisabled()
    expect(screen.getByText('seat for riders')).toBeInTheDocument()

    rerender(<SeatStepper value={8} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Add a seat' })).toBeDisabled()
    expect(screen.getByText('seats for riders')).toBeInTheDocument()
  })

  it('clamps a typed number into 1 to 8', () => {
    const onChange = vi.fn()
    render(<SeatStepper value={3} onChange={onChange} />)
    const input = screen.getByRole('spinbutton', { name: 'Seats available' })

    fireEvent.change(input, { target: { value: '20' } })
    expect(onChange).toHaveBeenLastCalledWith(8)

    fireEvent.change(input, { target: { value: '0' } })
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it('ignores input that is not a number', () => {
    const onChange = vi.fn()
    render(<SeatStepper value={3} onChange={onChange} />)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } })
    expect(onChange).not.toHaveBeenCalled()
  })
})