import type { Shift } from './model'
export function decimalUnits(value: string, scale = 100): number {
  const normalized = value.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized))
    throw new Error('Введите неотрицательное число, не более двух знаков после запятой.')
  const [whole, fraction = ''] = normalized.split('.')
  const hundredths = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  const result = Number((hundredths * BigInt(scale) + 50n) / 100n)
  if (!Number.isSafeInteger(result) || result > 1e12) throw new Error('Слишком большое значение.')
  return result
}
export const decimal = (value: number) => (value / 100).toFixed(2)
export function roundRatio(value: number, multiplier: number, divisor: number) {
  const result = Number(
    (BigInt(value) * BigInt(multiplier) + BigInt(divisor / 2)) / BigInt(divisor),
  )
  if (!Number.isSafeInteger(result)) throw new Error('Превышен допустимый размер суммы.')
  return result
}
export function workedMinutes(start: string, end: string, unpaid: number) {
  const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
  let difference = minutes(end) - minutes(start)
  if (difference <= 0) difference += 1440
  if (unpaid < 0 || unpaid >= difference) throw new Error('Перерыв должен быть короче смены.')
  return difference - unpaid
}
export function earnings(
  s: Pick<
    Shift,
    | 'hourlyRate'
    | 'workedMinutes'
    | 'checkAmount'
    | 'commissionPercent'
    | 'tipsAmount'
    | 'tipsPaymentMode'
    | 'tipsReceived'
  >,
) {
  const hourly = roundRatio(s.hourlyRate, s.workedMinutes, 60)
  const commission = roundRatio(s.checkAmount, s.commissionPercent, 10000)
  const tips = s.tipsAmount
  return {
    hourly,
    commission,
    tips,
    total: hourly + commission + tips,
    employer: hourly + commission + (s.tipsPaymentMode === 'employer' ? tips : 0),
    direct: s.tipsPaymentMode === 'direct' && s.tipsReceived ? tips : 0,
    pendingDirect: s.tipsPaymentMode === 'direct' && !s.tipsReceived ? tips : 0,
  }
}
export const money = (cents: number, currency = 'RUB') =>
  new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency,
    maximumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100)
export function summarize(shifts: Shift[]) {
  const result = shifts.reduce(
    (a, s) => {
      const e = earnings(s)
      return {
        total: a.total + e.total,
        employer: a.employer + e.employer,
        hourly: a.hourly + e.hourly,
        commission: a.commission + e.commission,
        tips: a.tips + e.tips,
        direct: a.direct + e.direct,
        pendingDirect: a.pendingDirect + e.pendingDirect,
        minutes: a.minutes + s.workedMinutes,
        checks: a.checks + s.checkAmount,
        count: a.count + 1,
        extra: a.extra + (s.shiftType === 'extra' ? 1 : 0),
      }
    },
    {
      total: 0,
      employer: 0,
      hourly: 0,
      commission: 0,
      tips: 0,
      direct: 0,
      pendingDirect: 0,
      minutes: 0,
      checks: 0,
      count: 0,
      extra: 0,
    },
  )
  if (Object.values(result).some((v) => !Number.isSafeInteger(v)))
    throw new Error(
      'Суммарные значения превышают предел точного расчёта. Уменьшите введённые суммы.',
    )
  return result
}
