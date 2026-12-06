import { act, renderHook } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Ride } from '../components/RideCard'
import { failOnConsoleError, signIn, testUser } from '../test/utils'
import { useOpenRide } from './useOpenRide'

const ownRide: Ride = { id: 'r1', driverId: testUser.id, departure: '', seatsLeft: 2 }
const otherRide: Ride = { id: 'r2', driverId: 'someone-else', departure: '', seatsLeft: 2 }

function renderOpenRide() {
  return renderHook(() => ({ ...useOpenRide(), path: useLocation().pathname }), { wrapper: MemoryRouter })
}

beforeEach(() => {
  failOnConsoleError()
})

describe('useOpenRide', () => {
  it("opens the edit page for the driver's own ride", () => {
    signIn()
    const { result } = renderOpenRide()
    expect(result.current.isOwn(ownRide)).toBe(true)

    act(() => result.current.openRide(ownRide))

    expect(result.current.path).toBe('/rides/r1/edit')
  })

  it("opens the details page for someone else's ride", () => {
    signIn()
    const { result } = renderOpenRide()
    expect(result.current.isOwn(otherRide)).toBe(false)

    act(() => result.current.openRide(otherRide))

    expect(result.current.path).toBe('/rides/r2')
  })

  it('treats every ride as someone else’s when signed out', () => {
    const { result } = renderOpenRide()
    expect(result.current.isOwn(ownRide)).toBe(false)
  })
})
