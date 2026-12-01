import { dayDiff, dateRange, dayAdd } from './dates'
import type { Cycle, Override, Shift } from './model'
export function baseDay(date: string, cycles: Cycle[]) {
  const cycle = cycles
    .filter((c) => c.effectiveFrom <= date)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]
  if (!cycle) return { type: 'rest' as const, phase: -1, cycle: undefined }
  const length = cycle.workDays + cycle.restDays
  const phase = (((dayDiff(date, cycle.anchorDate) + cycle.anchorPhase) % length) + length) % length
  return { type: phase < cycle.workDays ? ('work' as const) : ('rest' as const), phase, cycle }
}
export function scheduleDay(
  date: string,
  cycles: Cycle[],
  overrides: Override[],
  shifts: Shift[] = [],
) {
  const base = baseDay(date, cycles)
  const override = overrides.find((o) => o.date === date)
  const shift = shifts.find((s) => s.date === date)
  const type =
    override?.overrideType ??
    (shift?.completionStatus === 'completed' ? shift.shiftType : base.type)
  return { ...base, type, override, shift, isWork: ['work', 'extra', 'moved'].includes(type) }
}
export const dayTypes: Record<string, string> = {
  work: 'Рабочая смена',
  rest: 'Выходной',
  extra: 'Дополнительная смена',
  cancelled: 'Смена отменена',
  moved: 'Перенесённая смена',
}
export function nextDay(
  from: string,
  isWork: boolean,
  cycles: Cycle[],
  overrides: Override[],
  shifts: Shift[],
) {
  return dateRange(dayAdd(from, 1), dayAdd(from, 370)).find(
    (d) => scheduleDay(d, cycles, overrides, shifts).isWork === isWork,
  )
}
