import { addDays, addMonths, format, parseISO, startOfWeek } from 'date-fns'
import { ru } from 'date-fns/locale'
export const today = () => format(new Date(), 'yyyy-MM-dd')
export const dayAdd = (date: string, n: number) => format(addDays(parseISO(date), n), 'yyyy-MM-dd')
export const monthAdd = (date: string, n: number) =>
  format(addMonths(parseISO(date), n), 'yyyy-MM-dd')
export const monthStart = (date: string) => `${date.slice(0, 7)}-01`
export const weekStart = (date: string) =>
  format(startOfWeek(parseISO(date), { weekStartsOn: 1 }), 'yyyy-MM-dd')
export const dateLabel = (date: string, pattern = 'd MMMM yyyy') =>
  format(parseISO(date), pattern, { locale: ru })
// UTC is used only for arithmetic on date components, never for displaying a calendar date.
export const ordinal = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}
export const dayDiff = (a: string, b: string) => ordinal(a) - ordinal(b)
export function dateRange(start: string, endExclusive: string) {
  const count = Math.max(0, Math.min(110000, dayDiff(endExclusive, start)))
  return Array.from({ length: count }, (_, i) => dayAdd(start, i))
}
export function monthGridDates(date: string) {
  const first = monthStart(date)
  const last = dayAdd(monthAdd(first, 1), -1)
  return dateRange(weekStart(first), dayAdd(weekStart(last), 7))
}
export function monthDay(month: string, day: number, offset = 0) {
  const first = monthAdd(monthStart(month), offset)
  const last = dayAdd(monthAdd(first, 1), -1)
  return `${first.slice(0, 7)}-${String(Math.min(day, Number(last.slice(8)))).padStart(2, '0')}`
}
