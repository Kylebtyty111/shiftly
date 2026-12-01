import { dayAdd, dayDiff, monthAdd, monthDay, monthStart } from './dates'
import type { Allocation, Payment, PayrollRule, Period, Shift } from './model'
import { timestamps } from './model'
import { summarize } from './money'
export function periodsForMonth(month: string, rule: PayrollRule): Period[] {
  return (['advance', 'salary'] as const).map((type) => {
    const d = rule[type]
    return {
      id: `${rule.id}:${month.slice(0, 7)}:${type}`,
      payrollRuleId: rule.id,
      type,
      startDate: monthDay(month, d.start.day, d.start.monthOffset),
      endDateExclusive: dayAdd(monthDay(month, d.end.day, d.end.monthOffset), 1),
      expectedPaymentDate: monthDay(month, d.paymentDay),
      status: 'open',
      ...timestamps(),
    }
  })
}
export function validatePeriods(periods: Period[]) {
  const sorted = [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate))
  sorted.forEach((p, i) => {
    if (p.startDate >= p.endDateExclusive)
      throw new Error('Начало периода должно быть раньше окончания.')
    if (p.endDateExclusive > dayAdd(p.expectedPaymentDate, 1))
      throw new Error('Период не может заканчиваться после даты выплаты.')
    if (i && sorted[i - 1].endDateExclusive > p.startDate)
      throw new Error('Расчётные периоды пересекаются. Проверьте границы и смещения месяцев.')
  })
}
export function previewRule(rule: PayrollRule, from: string, months = 4) {
  return Array.from({ length: months }, (_, i) =>
    periodsForMonth(monthAdd(monthStart(from), i), rule),
  ).flat()
}
export function validateRule(rule: PayrollRule) {
  // Exercise every month including leap-day clamping over four years.
  validatePeriods(previewRule(rule, '2024-01-01', 48))
}
export function periodBalance(p: Period, shifts: Shift[], allocations: Allocation[]) {
  const accrued = summarize(
    shifts.filter(
      (s) =>
        s.completionStatus === 'completed' && s.date >= p.startDate && s.date < p.endDateExclusive,
    ),
  ).employer
  const paid = allocations
    .filter((a) => a.payrollPeriodId === p.id)
    .reduce((n, a) => n + a.allocatedAmount, 0)
  return { accrued, paid, balance: accrued - paid }
}
/** Salary settles the complete cycle, including the unpaid remainder of its advance. */
export function settlementBalance(
  p: Period,
  shifts: Shift[],
  allocations: Allocation[],
  periods: Period[],
) {
  if (p.type === 'advance')
    return {
      ...periodBalance(p, shifts, allocations),
      opening: 0,
      cycleStart: p.startDate,
      cycleAccrued: periodBalance(p, shifts, allocations).accrued,
      cyclePaid: periodBalance(p, shifts, allocations).paid,
    }
  const previousSalary = periods
    .filter((x) => x.type === 'salary' && x.endDateExclusive <= p.startDate)
    .sort((a, b) => b.endDateExclusive.localeCompare(a.endDateExclusive))[0]
  const advance = periods
    .filter(
      (x) =>
        x.type === 'advance' &&
        x.endDateExclusive <= p.startDate &&
        x.endDateExclusive > (previousSalary?.endDateExclusive || '1900-01-01'),
    )
    .sort((a, b) => b.endDateExclusive.localeCompare(a.endDateExclusive))[0]
  const cycleStart = previousSalary?.endDateExclusive || advance?.startDate || p.startDate
  const earnedBefore = summarize(
    shifts.filter((s) => s.completionStatus === 'completed' && s.date < cycleStart),
  ).employer
  const paidBefore = allocations
    .filter((a) =>
      periods.some((x) => x.id === a.payrollPeriodId && x.endDateExclusive <= cycleStart),
    )
    .reduce((sum, a) => sum + a.allocatedAmount, 0)
  const accrued = summarize(
    shifts.filter((s) => s.completionStatus === 'completed' && s.date < p.endDateExclusive),
  ).employer
  const paid = allocations
    .filter((a) =>
      periods.some((x) => x.id === a.payrollPeriodId && x.endDateExclusive <= p.endDateExclusive),
    )
    .reduce((sum, a) => sum + a.allocatedAmount, 0)
  return {
    accrued,
    paid,
    balance: accrued - paid,
    opening: earnedBefore - paidBefore,
    cycleStart,
    cycleAccrued: accrued - earnedBefore,
    cyclePaid: paid - paidBefore,
  }
}
export function suggestedPeriod(date: string, type: Payment['paymentType'], periods: Period[]) {
  const candidates = periods.filter((p) => type === 'other' || p.type === type)
  return [...candidates].sort(
    (a, b) =>
      Math.abs(dayDiff(a.expectedPaymentDate, date)) -
        Math.abs(dayDiff(b.expectedPaymentDate, date)) ||
      a.expectedPaymentDate.localeCompare(b.expectedPaymentDate),
  )[0]
}
export function validateAllocations(
  payment: Payment,
  allocations: Allocation[],
  periods: Period[],
) {
  if (
    !allocations.length ||
    allocations.reduce((n, a) => n + a.allocatedAmount, 0) !== payment.amount
  )
    throw new Error('Распределение по периодам должно точно совпадать с суммой выплаты.')
  if (new Set(allocations.map((a) => a.payrollPeriodId)).size !== allocations.length)
    throw new Error('Расчётный период указан дважды.')
  if (
    allocations.some(
      (a) => a.paymentId !== payment.id || !periods.some((p) => p.id === a.payrollPeriodId),
    )
  )
    throw new Error('Не найден расчётный период выплаты.')
}
