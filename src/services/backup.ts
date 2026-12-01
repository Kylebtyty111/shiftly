import { db, tableNames, type ShiftlyDB } from '../database/db'
import { backupSchema, type Backup } from '../domain/model'
import {
  periodsForMonth,
  validateAllocations,
  validatePeriods,
  validateRule,
} from '../domain/payroll'
import { summarize } from '../domain/money'

export function validateBackup(input: unknown): Backup {
  const b = backupSchema.parse(input)
  summarize(b.shifts)
  if (!Number.isSafeInteger(b.payments.reduce((sum, p) => sum + p.amount, 0)))
    throw new Error('Сумма выплат превышает предел точного расчёта.')
  for (const key of tableNames) {
    const ids = b[key].map((v) => v.id)
    if (ids.length !== new Set(ids).size)
      throw new Error('Повторяющиеся идентификаторы в резервной копии.')
  }
  const unique = (values: string[]) => values.length === new Set(values).size
  if (
    !unique(b.shifts.map((s) => s.date)) ||
    !unique(b.overrides.map((o) => o.date)) ||
    !unique(b.cycles.map((c) => c.effectiveFrom)) ||
    !unique(b.rules.map((r) => r.effectiveFrom))
  )
    throw new Error('Повторяющиеся даты в резервной копии.')
  if (b.metadata[0].onboardingCompleted && (!b.settings.length || !b.cycles.length))
    throw new Error('Отсутствуют настройки или рабочий цикл.')
  b.rules.forEach(validateRule)
  validatePeriods(b.periods)
  if (b.periods.some((p) => !b.rules.some((r) => r.id === p.payrollRuleId)))
    throw new Error('Нарушена связь расчётного периода.')
  for (const period of b.periods) {
    const rule = b.rules.find((rule) => rule.id === period.payrollRuleId)!
    const expected = periodsForMonth(period.expectedPaymentDate, rule).find(
      (p) => p.type === period.type,
    )!
    if (
      period.startDate !== expected.startDate ||
      period.endDateExclusive !== expected.endDateExclusive ||
      period.expectedPaymentDate !== expected.expectedPaymentDate
    )
      throw new Error('Границы периода не соответствуют сохранённому правилу.')
  }
  b.payments.forEach((p) =>
    validateAllocations(
      p,
      b.allocations.filter((a) => a.paymentId === p.id),
      b.periods,
    ),
  )
  if (
    b.allocations.some(
      (a) =>
        !b.payments.some((p) => p.id === a.paymentId) ||
        !b.periods.some((p) => p.id === a.payrollPeriodId),
    )
  )
    throw new Error('Нарушена связь выплаты.')
  for (const o of b.overrides) {
    if (o.overrideType === 'moved' && !o.relatedOverrideId)
      throw new Error('Отсутствует исходная дата переноса.')
    if (o.relatedOverrideId || o.relatedDate) {
      const pair = b.overrides.find((p) => p.id === o.relatedOverrideId)
      if (
        !pair ||
        pair.relatedOverrideId !== o.id ||
        pair.date !== o.relatedDate ||
        pair.relatedDate !== o.date ||
        ![o.overrideType, pair.overrideType].includes('moved') ||
        ![o.overrideType, pair.overrideType].includes('cancelled')
      )
        throw new Error('Нарушена связь переноса.')
    }
  }
  for (const s of b.shifts) {
    const o = b.overrides.find((o) => o.date === s.date)
    if (s.completionStatus === 'cancelled' && o?.overrideType !== 'cancelled')
      throw new Error('Нарушен статус отменённой смены.')
    if (s.completionStatus === 'completed' && o?.overrideType === 'cancelled')
      throw new Error('Активная смена на отменённой дате.')
  }
  return b
}
export async function exportData(database: ShiftlyDB = db): Promise<Backup> {
  return database.transaction('r', database.tables, async () => {
    const entries = await Promise.all(
      tableNames.map(async (name) => [name, await database.table(name).toArray()]),
    )
    return validateBackup({
      format: 'Shiftly',
      version: 1,
      createdAt: new Date().toISOString(),
      ...Object.fromEntries(entries),
    })
  })
}
export async function importData(input: unknown, database: ShiftlyDB = db) {
  const backup = validateBackup(input)
  await database.transaction('rw', database.tables, async () => {
    for (const name of tableNames) {
      await database.table(name).clear()
      await database.table(name).bulkAdd(backup[name])
    }
  })
}
export function download(content: string, name: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export async function shareOrDownload(content: string, name: string, type: string, share = false) {
  const file = new File([content], name, { type })
  if (share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] })
  else download(content, name, type)
}
