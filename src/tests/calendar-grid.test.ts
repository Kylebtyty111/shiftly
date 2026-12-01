import { describe, expect, it } from 'vitest'
import { monthGridDates } from '../domain/dates'

describe('Календарь содержит только недели выбранного месяца', () => {
  it.each([
    ['2026-12-01', 35, '2026-11-30', '2027-01-03'],
    ['2026-11-01', 42, '2026-10-26', '2026-12-06'],
    ['2021-02-01', 28, '2021-02-01', '2021-02-28'],
    ['2024-02-01', 35, '2024-01-29', '2024-03-03'],
    ['2026-05-01', 35, '2026-04-27', '2026-05-31'],
  ])('%s: %i ячеек', (month, length, first, last) => {
    const dates = monthGridDates(String(month))
    expect(dates).toHaveLength(Number(length))
    expect(dates[0]).toBe(first)
    expect(dates.at(-1)).toBe(last)
  })
  it('каждая строка содержит день выбранного месяца, включая границы годов', () => {
    for (let year = 2020; year <= 2040; year++) {
      for (let month = 1; month <= 12; month++) {
        const prefix = `${year}-${String(month).padStart(2, '0')}`
        const dates = monthGridDates(`${prefix}-15`)
        expect(dates.length % 7).toBe(0)
        for (let i = 0; i < dates.length; i += 7) {
          expect(dates.slice(i, i + 7).some((date) => date.startsWith(prefix))).toBe(true)
        }
      }
    }
  })
})
