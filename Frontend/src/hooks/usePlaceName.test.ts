import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reverseGeocode } from '../lib/geocode'
import { deferred, failOnConsoleError } from '../test/utils'
import { usePlaceName } from './usePlaceName'

vi.mock('../lib/geocode', () => ({ reverseGeocode: vi.fn() }))

beforeEach(() => {
  failOnConsoleError()
  vi.mocked(reverseGeocode).mockReset()
})

describe('usePlaceName', () => {
  it('is null until the name is found', async () => {
    vi.mocked(reverseGeocode).mockResolvedValue('St. Vital')
    const { result } = renderHook(() => usePlaceName([-97.1, 49.85]))
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).toBe('St. Vital'))
    expect(reverseGeocode).toHaveBeenCalledWith([-97.1, 49.85])
  })

  it('looks nothing up without coordinates', () => {
    const { result } = renderHook(() => usePlaceName(null))
    expect(result.current).toBeNull()
    expect(reverseGeocode).not.toHaveBeenCalled()
  })

  it('stays null when the lookup fails', async () => {
    vi.mocked(reverseGeocode).mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => usePlaceName([-97.1, 49.85]))
    await waitFor(() => expect(reverseGeocode).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current).toBeNull()
  })

  it('does not look up the same point twice, but does look up a new one', async () => {
    vi.mocked(reverseGeocode).mockResolvedValueOnce('St. Vital').mockResolvedValueOnce('Transcona')
    const { result, rerender } = renderHook(({ point }) => usePlaceName(point), { initialProps: { point: [-97.1, 49.85] } })
    await waitFor(() => expect(result.current).toBe('St. Vital'))

    rerender({ point: [-97.1, 49.85] })
    expect(reverseGeocode).toHaveBeenCalledTimes(1)

    rerender({ point: [-96.98, 49.9] })
    // The old name is never shown for the new point.
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).toBe('Transcona'))
  })

  it('does not update after unmount', async () => {
    const answer = deferred<string | null>()
    vi.mocked(reverseGeocode).mockReturnValue(answer.promise)
    const { result, unmount } = renderHook(() => usePlaceName([-97.1, 49.85]))
    unmount()
    answer.resolve('St. Vital')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current).toBeNull()
  })
})
