import { describe, expect, it } from 'vitest'
import { dateFormat, timeFormat } from './format'

// Local time, so the tests work in any time zone.
const departure = new Date(2026, 10, 4, 15, 43)

describe('format', () => {
  it('shows the date as weekday, month and day', () => {
    expect(dateFormat.format(departure)).toBe('Wed, Nov 4')
  })

  it('shows the time with a.m. or p.m.', () => {
    expect(timeFormat.format(departure)).toMatch(/^3:43\sp\.m\.$/)
  })
})
