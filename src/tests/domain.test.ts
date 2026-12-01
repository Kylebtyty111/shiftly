import { describe, expect, it } from 'vitest'
import { baseDay, scheduleDay } from '../domain/schedule'
import { dayAdd, dayDiff, monthDay } from '../domain/dates'
import { decimalUnits, earnings, workedMinutes } from '../domain/money'
import {
  periodsForMonth,
  validateRule,
  validatePeriods,
  periodBalance,
  validateAllocations,
} from '../domain/payroll'
import { timestamps, dateSchema, type Cycle, type Shift, type PayrollRule } from '../domain/model'
import { calendarExport, csvExport } from '../services/exports'
import { defaultSettings } from '../domain/model'
const cycle: Cycle = {
  id: 'cycle',
  effectiveFrom: '1900-01-01',
  anchorDate: '2024-02-28',
  workDays: 2,
  restDays: 2,
  anchorPhase: 0,
  ...timestamps(),
}
const shift: Shift = {
  id: 'shift',
  date: '2024-02-28',
  shiftType: 'work',
  completionStatus: 'completed',
  startTime: '20:00',
  endTime: '04:00',
  breakMinutes: 30,
  workedMinutes: 450,
  hourlyRate: 30000,
  checkAmount: 1000000,
  commissionPercent: 500,
  tipsAmount: 150000,
  tipsPaymentMode: 'direct',
  tipsReceived: true,
  note: '',
  ...timestamps(),
}
const rule: PayrollRule = {
  id: 'rule',
  effectiveFrom: '1900-01-01',
  advance: { paymentDay: 10, start: { day: 25, monthOffset: -1 }, end: { day: 9, monthOffset: 0 } },
  salary: { paymentDay: 25, start: { day: 10, monthOffset: 0 }, end: { day: 24, monthOffset: 0 } },
  ...timestamps(),
}
describe('Независимый цикл графика', () => {
  it.each([
    ['2024-02-28', 'work'],
    ['2024-02-29', 'work'],
    ['2024-03-01', 'rest'],
    ['2024-03-02', 'rest'],
    ['2024-03-03', 'work'],
    ['2024-02-27', 'rest'],
  ])('%s = %s', (d, type) => expect(baseDay(d, [cycle]).type).toBe(type))
  it('сохраняет цикл при подработке, отмене и переносе', () => {
    const overrides = [
      { id: 'o', date: '2024-03-01', overrideType: 'extra' as const, note: '', ...timestamps() },
    ]
    expect(scheduleDay('2024-03-01', [cycle], overrides).type).toBe('extra')
    expect(scheduleDay('2024-03-03', [cycle], overrides).type).toBe('work')
    expect(
      scheduleDay(
        '2024-02-28',
        [cycle],
        [{ ...overrides[0], date: '2024-02-28', overrideType: 'cancelled' }],
      ).isWork,
    ).toBe(false)
  })
  it('новый цикл не меняет историю и заполненные смены', () => {
    const next = {
      ...cycle,
      id: 'new',
      effectiveFrom: '2024-03-01',
      anchorDate: '2024-03-01',
      anchorPhase: 0,
    }
    expect(baseDay('2024-02-29', [cycle, next]).type).toBe('work')
    expect(baseDay('2024-03-01', [cycle, next]).type).toBe('work')
    expect(
      scheduleDay('2024-03-03', [cycle, next], [], [{ ...shift, date: '2024-03-03' }]).isWork,
    ).toBe(true)
  })
  it('переходит через год', () => {
    const c = { ...cycle, anchorDate: '2025-12-31' }
    expect(baseDay('2026-01-01', [c]).phase).toBe(1)
  })
  it('арифметика календарных дат не зависит от DST', () => {
    expect(dayDiff('2024-03-11', '2024-03-09')).toBe(2)
    expect(dayAdd('2024-02-28', 1)).toBe('2024-02-29')
    expect(dayAdd('2026-12-31', 1)).toBe('2027-01-01')
  })
  it.each(['2023-02-29', '2024-13-01', '2024-04-31', '2024-1-01', '1899-01-01'])(
    'отклоняет дату %s',
    (date) => expect(dateSchema.safeParse(date).success).toBe(false),
  )
})
describe('Точные финансовые расчёты', () => {
  it('считает ставку, процент и прямые чаевые отдельно', () =>
    expect(earnings(shift)).toEqual({
      hourly: 225000,
      commission: 50000,
      tips: 150000,
      total: 425000,
      employer: 275000,
      direct: 150000,
      pendingDirect: 0,
    }))
  it('учитывает чаевые от работодателя как долг', () => {
    const e = earnings({ ...shift, tipsPaymentMode: 'employer' })
    expect(e.employer).toBe(425000)
    expect(e.direct).toBe(0)
  })
  it('неполученные прямые чаевые не увеличивают долг работодателя', () => {
    const e = earnings({ ...shift, tipsReceived: false })
    expect(e.employer).toBe(275000)
    expect(e.pendingDirect).toBe(150000)
  })
  it('переход через полночь и перерыв', () => expect(workedMinutes('20:00', '04:00', 30)).toBe(450))
  it('округляет дробные часы один раз до копейки', () =>
    expect(earnings({ ...shift, workedMinutes: 1, hourlyRate: 100 }).hourly).toBe(2))
  it('округляет процент от чеков', () =>
    expect(earnings({ ...shift, checkAmount: 101, commissionPercent: 5000 }).commission).toBe(51))
  it.each([
    ['0.10', 10],
    ['123,45', 12345],
    ['0', 0],
    ['1.01', 101],
  ])('денежный ввод %s', (v, n) => expect(decimalUnits(v)).toBe(n))
  it.each(['-1', '1e8', '0.001', '<script>', 'Infinity'])('отклоняет ввод %s', (v) =>
    expect(() => decimalUnits(v)).toThrow(),
  )
  it('отклоняет перерыв длиннее смены', () =>
    expect(() => workedMinutes('10:00', '12:00', 121)).toThrow())
  it('поддерживает индивидуальную ставку', () =>
    expect(earnings({ ...shift, hourlyRate: 40000 }).hourly).toBe(300000))
})
describe('Расчётные периоды и задолженность', () => {
  it('создаёт переходящий период с полуоткрытой границей', () => {
    const p = periodsForMonth('2026-01-01', rule)
    expect(p[0].startDate).toBe('2025-12-25')
    expect(p[0].endDateExclusive).toBe('2026-01-10')
    expect(p[1].startDate).toBe('2026-01-10')
    expect(p[1].endDateExclusive).toBe('2026-01-25')
  })
  it('валидирует правила за 48 месяцев', () => expect(() => validateRule(rule)).not.toThrow())
  it('подставляет последний день месяца', () => {
    expect(monthDay('2024-02-01', 31)).toBe('2024-02-29')
    expect(monthDay('2025-02-01', 31)).toBe('2025-02-28')
  })
  it('запрещает пересечения', () =>
    expect(() =>
      validateRule({ ...rule, salary: { ...rule.salary, start: { day: 9, monthOffset: 0 } } }),
    ).toThrow())
  it('не дублирует начисление на границе', () => {
    const [a, b] = periodsForMonth('2024-03-01', rule)
    const s = { ...shift, date: '2024-03-10' }
    expect(periodBalance(a, [s], []).accrued).toBe(0)
    expect(periodBalance(b, [s], []).accrued).toBe(275000)
  })
  it('частичные выплаты и переплата', () => {
    const p = periodsForMonth('2024-03-01', rule)[0]
    const a = [
      { id: 'a', paymentId: 'p', payrollPeriodId: p.id, allocatedAmount: 200000 },
      { id: 'b', paymentId: 'q', payrollPeriodId: p.id, allocatedAmount: 100000 },
    ]
    expect(periodBalance(p, [shift], a).balance).toBe(-25000)
  })
  it('проверяет сумму распределения', () => {
    const p = {
      id: 'pay',
      paymentDate: '2024-03-10',
      paymentType: 'salary' as const,
      amount: 100,
      note: '',
      ...timestamps(),
    }
    expect(() => validateAllocations(p, [], [])).toThrow()
  })
  it('запрещает отрицательный период', () =>
    expect(() =>
      validatePeriods([
        { ...periodsForMonth('2024-03-01', rule)[0], endDateExclusive: '2024-01-01' },
      ]),
    ).toThrow())
})
describe('Безопасный экспорт', () => {
  it('CSV показывает часы, ставку и начисление работодателя с десятичной запятой', () => {
    const csv = csvExport([{ ...shift, workedMinutes: 720 }], 'RUB')
    const [header, row] = csv.split('\r\n')
    expect(header).toContain('Отработано (часов)')
    expect(header).toContain('Начислено от работодателя (RUB)')
    expect(header).not.toContain('Минуты')
    expect(row.split(';').slice(1, 4)).toEqual(['"12"', '"300,00"', '"3600,00"'])
    expect(row).toContain('"4100,00"')
  })
  it('CSV нейтрализует формулу в заметке', () => {
    const csv = csvExport([{ ...shift, note: '=HYPERLINK("bad")' }], 'RUB')
    expect(csv).toContain('"\'=HYPERLINK')
    expect(csv.startsWith('\uFEFF')).toBe(true)
  })
  it('iCalendar содержит смену, переход полуночи и VALARM, без финансов', () => {
    const ics = calendarExport(
      '2024-02-28',
      '2024-02-29',
      defaultSettings(),
      [cycle],
      [],
      [shift],
      { id: 'shift', enabled: true, offsetMinutes: 60, reminderTime: '09:00' },
    )
    expect(ics).toContain('DTSTART:20240228T200000')
    expect(ics).toContain('DTEND:20240229T040000')
    expect(ics).toContain('TRIGGER:-PT60M')
    expect(ics).not.toContain('425000')
    expect(ics).not.toContain('150000')
    for (const line of ics.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })
})
