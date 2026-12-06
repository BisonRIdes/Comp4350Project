import { describe, expect, it } from 'vitest'
import { readSeenDecisions, writeSeenDecisions } from './seenDecisions'

describe('seenDecisions', () => {
  it('returns null when nothing was saved', () => {
    expect(readSeenDecisions('u1')).toBeNull()
  })

  it('reads back what was written', () => {
    writeSeenDecisions('u1', ['r1', 'r2'])
    expect(readSeenDecisions('u1')).toEqual(['r1', 'r2'])
  })

  it('keeps each user separate', () => {
    writeSeenDecisions('u1', ['r1'])
    expect(readSeenDecisions('u2')).toBeNull()
  })

  it('returns null when the saved value is broken', () => {
    localStorage.setItem('seenDecisions:u1', '{not json')
    expect(readSeenDecisions('u1')).toBeNull()
  })
})