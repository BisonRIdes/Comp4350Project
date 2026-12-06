import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { stubUpdates, updatesWrapper } from '../test/utils'
import { useUpdates } from './useUpdates'

describe('useUpdates', () => {
  it('returns the updates from the provider', () => {
    const updates = stubUpdates({ error: 'offline' })
    const { result } = renderHook(() => useUpdates(), { wrapper: updatesWrapper(() => updates) })
    expect(result.current).toBe(updates)
  })

  it('throws outside the provider', () => {
    // React logs the error it catches; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useUpdates())).toThrow('useUpdates must be used inside UpdatesProvider')
  })
})
