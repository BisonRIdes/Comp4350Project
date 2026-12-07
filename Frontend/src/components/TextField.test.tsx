import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TextField } from './TextField'

describe('TextField', () => {
  it('labels the input and passes props through', async () => {
    const onChange = vi.fn()
    render(<TextField label="Username" name="username" onChange={onChange} />)

    const input = screen.getByLabelText('Username')
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveAttribute('name', 'username')
    expect(input).not.toHaveAttribute('aria-describedby')
    expect(input).not.toHaveAttribute('aria-invalid')

    await userEvent.type(input, 'bison')
    expect(onChange).toHaveBeenCalled()
  })

  it('describes the input with its hint', () => {
    render(<TextField label="Username" hint="3 to 36 characters" />)
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription('3 to 36 characters')
  })

  it('shows an error instead of the hint and marks the input invalid', () => {
    render(<TextField label="Username" hint="3 to 36 characters" error="Too short." />)
    const input = screen.getByLabelText('Username')
    expect(input).toHaveAccessibleDescription('Too short.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('3 to 36 characters')).not.toBeInTheDocument()
  })

  it('shows the suffix and announces it with the message', () => {
    render(<TextField label="Email" suffix="@myumanitoba.ca" error="Required." />)
    expect(screen.getByText('@myumanitoba.ca')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('@myumanitoba.ca Required.')
  })

  it('lets the user show and hide a password', async () => {
    render(<TextField label="Password" type="password" />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')

    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(input).toHaveAttribute('type', 'text')

    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(input).toHaveAttribute('type', 'password')
  })

  it('has no show button for other fields', () => {
    render(<TextField label="Username" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
