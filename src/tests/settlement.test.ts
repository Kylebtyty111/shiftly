import { describe, it, expect } from 'vitest'
import { periodsForMonth, settlementBalance, suggestedPeriod } from '../domain/payroll'
import { timestamps, type PayrollRule, type Shift, type Allocation } from '../domain/model'
const rule: PayrollRule = {
  id: 'r',
  effectiveFrom: '1900-01-01',
  advance: {
    paymentDay: 10,
    start: { day: 25, monthOffset: -1 },
    end: { day: 10, monthOffset: 0 },
  },
  salary: { paymentDay: 25, start: { day: 11, monthOffset: 0 }, end: { day: 24, monthOffset: 0 } },
  ...timestamps(),
}
const periods = [...periodsForMonth('2026-11-01', rule), ...periodsForMonth('2026-12-01', rule)]
const salary = periods.find((p) => p.expectedPaymentDate === '2026-12-25')!,
  advance = periods.find((p) => p.expectedPaymentDate === '2026-12-10')!
const shift = (date: string, amount: number): Shift => ({
  id: date,
  date,
  shiftType: 'work',
  completionStatus: 'completed',
  startTime: '10:00',
  endTime: '11:00',
  breakMinutes: 0,
  workedMinutes: 60,
  hourlyRate: amount,
  checkAmount: 0,
  commissionPercent: 0,
  tipsAmount: 200000,
  tipsPaymentMode: 'direct',
  tipsReceived: true,
  note: '',
  ...timestamps(),
})
const paid: Allocation[] = [
  { id: 'a', paymentId: 'p', payrollPeriodId: advance.id, allocatedAmount: 1500000 },
]
describe('Аванс автоматически уменьшает расчёт зарплаты', () => {
  it('16000 заработано минус 15000 аванс = 1000 к зарплате', () => {
    const b = settlementBalance(salary, [shift('2026-12-01', 1600000)], paid, periods)
    expect(b.balance).toBe(100000)
    expect(b.cyclePaid).toBe(1500000)
    expect(b.cycleStart).toBe('2026-11-25')
  })
  it('следующие смены увеличивают остаток; прямые чаевые не включаются', () => {
    const b = settlementBalance(
      salary,
      [shift('2026-12-01', 1600000), shift('2026-12-15', 900000)],
      paid,
      periods,
    )
    expect(b.balance).toBe(1000000)
    expect(b.cycleAccrued).toBe(2500000)
  })
  it('учитывает выплаты зарплаты и не списывает аванс повторно', () => {
    const b = settlementBalance(
      salary,
      [shift('2026-12-01', 1600000), shift('2026-12-15', 900000)],
      [...paid, { id: 'b', paymentId: 'q', payrollPeriodId: salary.id, allocatedAmount: 1000000 }],
      periods,
    )
    expect(b.balance).toBe(0)
  })
  it('показывает переплату и переносит старый долг', () => {
    expect(settlementBalance(salary, [shift('2026-12-01', 1400000)], paid, periods).balance).toBe(
      -100000,
    )
    const b = settlementBalance(
      salary,
      [shift('2026-11-15', 50000), shift('2026-12-01', 1600000)],
      paid,
      periods,
    )
    expect(b.opening).toBe(50000)
    expect(b.balance).toBe(150000)
  })
  it('подбирает аванс даже если получен позже плановой даты', () => {
    expect(suggestedPeriod('2026-12-11', 'advance', periods)?.id).toBe(advance.id)
    expect(suggestedPeriod('2026-12-25', 'salary', periods)?.id).toBe(salary.id)
  })
})
