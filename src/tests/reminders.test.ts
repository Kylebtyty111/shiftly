import { describe, it, expect } from 'vitest'
import { defaultSettings, timestamps } from '../domain/model'
import type { AppData } from '../app/context'
import { internalReminders } from '../services/reminders'
import { calendarExport } from '../services/exports'
import { periodsForMonth } from '../domain/payroll'
function fixture(): AppData {
  return {
    settings: { ...defaultSettings(), createdAt: '2024-02-01T00:00:00.000Z' },
    cycles: [
      {
        id: 'cycle',
        effectiveFrom: '2024-02-01',
        anchorDate: '2024-02-28',
        anchorPhase: 0,
        workDays: 2,
        restDays: 2,
        ...timestamps(),
      },
    ],
    overrides: [],
    shifts: [],
    rules: [],
    periods: [],
    payments: [],
    allocations: [],
    metadata: undefined,
    reminders: [{ id: 'shift', enabled: true, reminderTime: '08:00', offsetMinutes: 60 }],
  }
}
describe('Настраиваемые локальные напоминания', () => {
  it('показывает смену за настроенный час', () => {
    const d = fixture()
    expect(
      internalReminders(d, new Date('2024-02-28T09:30:00')).some(
        (r) => r.id === 'shift-2024-02-28',
      ),
    ).toBe(true)
  })
  it('не показывает до времени или до отступа', () => {
    const d = fixture()
    expect(internalReminders(d, new Date('2024-02-28T07:30:00'))).toHaveLength(0)
    expect(internalReminders(d, new Date('2024-02-28T08:30:00'))).toHaveLength(0)
  })
  it('выключенное напоминание отсутствует', () => {
    const d = fixture()
    d.reminders[0].enabled = false
    expect(internalReminders(d, new Date('2024-02-28T09:30:00'))).toHaveLength(0)
  })
  it('напоминает заполнить после окончания и отступа', () => {
    const d = fixture()
    d.settings.createdAt = '2024-02-28T00:00:00.000Z'
    d.reminders = [{ id: 'fill', enabled: true, reminderTime: '08:00', offsetMinutes: 30 }]
    expect(internalReminders(d, new Date('2024-02-28T22:20:00'))).toHaveLength(0)
    expect(internalReminders(d, new Date('2024-02-28T22:40:00'))[0]?.id).toBe('fill')
  })
  it('экспортирует VALARM заполнения и день выплаты без сумм', () => {
    const d = fixture()
    const periods = periodsForMonth('2024-03-01', {
      id: 'r',
      effectiveFrom: '2024-01-01',
      advance: {
        paymentDay: 10,
        start: { day: 25, monthOffset: -1 },
        end: { day: 9, monthOffset: 0 },
      },
      salary: {
        paymentDay: 25,
        start: { day: 10, monthOffset: 0 },
        end: { day: 24, monthOffset: 0 },
      },
      ...timestamps(),
    })
    const r = { id: 'fill' as const, enabled: true, reminderTime: '09:00', offsetMinutes: 30 }
    const ics = calendarExport(
      '2024-03-01',
      '2024-04-01',
      d.settings,
      d.cycles,
      [],
      [],
      d.reminders[0],
      { fill: r, payment: { ...r, id: 'payment' }, periods },
    )
    expect(ics).toContain('TRIGGER;RELATED=END:PT30M')
    expect(ics).toContain('DTSTART:20240310T090000')
    expect(ics).toContain('TRIGGER:PT0M')
  })
})
