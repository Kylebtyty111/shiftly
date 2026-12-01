import type { AppData } from '../app/context'
import { dateLabel, dateRange, dayAdd, today } from '../domain/dates'
import { scheduleDay } from '../domain/schedule'
export function internalReminders(data: AppData, at = new Date()) {
  const localDate = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
  const clock = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  const enabled = (id: string) =>
    data.reminders.find((r) => r.id === id && r.enabled && clock >= r.reminderTime)
  const result: { id: string; message: string; date?: string }[] = []
  const shiftReminder = enabled('shift')
  if (shiftReminder) {
    for (const date of dateRange(localDate, dayAdd(localDate, 8))) {
      const day = scheduleDay(date, data.cycles, data.overrides, data.shifts)
      if (!day.isWork || day.shift?.completionStatus === 'completed') continue
      const startTime =
        day.shift?.startTime || day.override?.plannedStart || data.settings.defaultShiftStart
      const begin = new Date(`${date}T${startTime}`).getTime()
      if (at.getTime() >= begin - shiftReminder.offsetMinutes * 60000 && at.getTime() <= begin)
        result.push({
          id: `shift-${date}`,
          date,
          message: `Смена ${dateLabel(date, 'd MMMM')} начинается в ${startTime}.`,
        })
    }
  }
  const fillReminder = enabled('fill')
  if (fillReminder) {
    const since = [dayAdd(localDate, -90), data.settings.createdAt.slice(0, 10)].sort().at(-1)!
    const missing = dateRange(since, dayAdd(localDate, 1)).filter((date) => {
      const day = scheduleDay(date, data.cycles, data.overrides, data.shifts)
      if (!day.isWork || day.shift?.completionStatus === 'completed') return false
      const startTime = day.override?.plannedStart || data.settings.defaultShiftStart,
        endTime = day.override?.plannedEnd || data.settings.defaultShiftEnd
      const end = new Date(`${endTime <= startTime ? dayAdd(date, 1) : date}T${endTime}`).getTime()
      return at.getTime() >= end + fillReminder.offsetMinutes * 60000
    })
    if (missing.length)
      result.push({
        id: 'fill',
        date: missing.at(-1),
        message: `Ожидают заполнения: ${missing.length} смен. Начните с ${dateLabel(missing.at(-1)!, 'd MMMM')}.`,
      })
  }
  if (enabled('payment')) {
    for (const p of data.periods.filter((p) => p.expectedPaymentDate === localDate))
      result.push({
        id: p.id,
        message: `Сегодня запланирован ${p.type === 'advance' ? 'аванс' : 'день зарплаты'}. Запишите выплату после фактического получения.`,
      })
  }
  return result
}
