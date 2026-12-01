import type { Cycle, Override, Settings, Shift, Reminder, Period } from '../domain/model'
import { dateRange, dayAdd } from '../domain/dates'
import { scheduleDay } from '../domain/schedule'
import { earnings } from '../domain/money'
const escapeICS = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
const stamp = (d: string, t: string) => `${d.replaceAll('-', '')}T${t.replace(':', '')}00`
function fold(line: string) {
  const encoder = new TextEncoder()
  let result = '',
    current = '',
    bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (bytes + size > 73) {
      result += `${current}\r\n `
      current = ''
      bytes = 1
    }
    current += char
    bytes += size
  }
  return result + current
}
export function calendarExport(
  start: string,
  end: string,
  settings: Settings,
  cycles: Cycle[],
  overrides: Override[],
  shifts: Shift[],
  reminder?: Reminder,
  options?: { fill?: Reminder; payment?: Reminder; periods: Period[] },
) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Shiftly//Local Calendar//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  for (const d of dateRange(start, end)) {
    const state = scheduleDay(d, cycles, overrides, shifts)
    if (!state.isWork) continue
    const begin =
        state.shift?.startTime || state.override?.plannedStart || settings.defaultShiftStart,
      finish = state.shift?.endTime || state.override?.plannedEnd || settings.defaultShiftEnd
    lines.push(
      'BEGIN:VEVENT',
      `UID:shiftly-${d}@local.invalid`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
      `DTSTART:${stamp(d, begin)}`,
      `DTEND:${stamp(finish <= begin ? dayAdd(d, 1) : d, finish)}`,
      `SUMMARY:${escapeICS(state.type === 'extra' ? 'Shiftly · дополнительная смена' : 'Shiftly · рабочая смена')}`,
      'DESCRIPTION:Время по местному календарю. Изменения в Shiftly требуют повторного экспорта.',
    )
    if (reminder?.enabled)
      lines.push(
        'BEGIN:VALARM',
        `TRIGGER:-PT${reminder.offsetMinutes}M`,
        'ACTION:DISPLAY',
        'DESCRIPTION:Рабочая смена',
        'END:VALARM',
      )
    if (options?.fill?.enabled && state.shift?.completionStatus !== 'completed')
      lines.push(
        'BEGIN:VALARM',
        `TRIGGER;RELATED=END:PT${options.fill.offsetMinutes}M`,
        'ACTION:DISPLAY',
        'DESCRIPTION:Заполните смену в Shiftly',
        'END:VALARM',
      )
    lines.push('END:VEVENT')
  }
  if (options?.payment?.enabled)
    for (const p of options.periods.filter(
      (p) => p.expectedPaymentDate >= start && p.expectedPaymentDate < end,
    )) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:shiftly-pay-${p.id.replaceAll(':', '-')}@local.invalid`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
        `DTSTART:${stamp(p.expectedPaymentDate, options.payment.reminderTime)}`,
        'DURATION:PT15M',
        `SUMMARY:Shiftly · ${p.type === 'advance' ? 'день аванса' : 'день зарплаты'}`,
        'BEGIN:VALARM',
        'TRIGGER:PT0M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Запланированная дата выплаты',
        'END:VALARM',
        'END:VEVENT',
      )
    }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
export function csvExport(shifts: Shift[], currency: string) {
  const amount = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')
  const cell = (value: string | number) => {
    let text = String(value)
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`
    return `"${text.replaceAll('"', '""')}"`
  }
  const rows: (string | number)[][] = [
    [
      'Дата',
      'Отработано (часов)',
      `Ставка за час (${currency})`,
      `Оплата за отработанные часы (${currency})`,
      `Заработано от чеков (${currency})`,
      `Чаевые (${currency})`,
      `Всего заработано (${currency})`,
      `Начислено от работодателя (${currency})`,
      'Заметка',
    ],
  ]
  shifts.forEach((s) => {
    const e = earnings(s)
    rows.push([
      s.date,
      (s.workedMinutes / 60)
        .toFixed(4)
        .replace(/\.?0+$/, '')
        .replace('.', ','),
      amount(s.hourlyRate),
      amount(e.hourly),
      amount(e.commission),
      amount(e.tips),
      amount(e.total),
      amount(e.employer),
      s.note,
    ])
  })
  return '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n')
}
