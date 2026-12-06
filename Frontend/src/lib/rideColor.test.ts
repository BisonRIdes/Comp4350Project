import { describe, expect, it } from 'vitest'
import { rideColors } from './rideColor'

describe('rideColors', () => {
  it('gives every ride a colour', () => {
    const colors = rideColors(['a', 'b', 'c'])
    expect([...colors.keys()].sort()).toEqual(['a', 'b', 'c'])
  })

  it('never gives two rides the same colour', () => {
    const ids = Array.from({ length: 500 }, (_, i) => `ride-${i}`)
    const colors = rideColors(ids)
    expect(new Set(colors.values()).size).toBe(ids.length)
  })

  it('gives the same colours no matter the order', () => {
    expect(rideColors(['a', 'b', 'c'])).toEqual(rideColors(['c', 'a', 'b']))
  })

  it('handles duplicate ids and an empty list', () => {
    expect(rideColors(['a', 'a']).size).toBe(1)
    expect(rideColors([]).size).toBe(0)
  })
})