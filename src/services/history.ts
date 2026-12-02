import { db } from '../database/db'
import { monthAdd, today } from '../domain/dates'
import { summarize } from '../domain/money'

const tables = [db.shifts, db.payments, db.allocations]

async function readHistoryRange(from: string, through: string) {
  const monthPattern = /^(?:19\d{2}|20\d{2}|21\d{2}|2200)-(?:0[1-9]|1[0-2])$/
  if (
    !monthPattern.test(from) ||
    !monthPattern.test(through) ||
    from > through ||
    through > today().slice(0, 7)
  ) {
    throw new Error('Выберите корректный диапазон месяцев до текущего месяца включительно.')
  }
  const start = `${from}-01`
  const end = monthAdd(`${through}-01`, 1)
  const inRange = (date: string) => date >= start && date < end
  const [shifts, payments, allocations] = await Promise.all([
    db.shifts.toArray(),
    db.payments.toArray(),
    db.allocations.toArray(),
  ])
  const removedShifts = shifts.filter((shift) => inRange(shift.date))
  const removedPayments = payments.filter((payment) => inRange(payment.paymentDate))
  const paymentIds = new Set(removedPayments.map((payment) => payment.id))
  const removedAllocations = allocations.filter((allocation) =>
    paymentIds.has(allocation.paymentId),
  )
  const completed = shifts.filter(
    (shift) => shift.completionStatus === 'completed' && shift.date <= today(),
  )
  const before =
    summarize(completed).employer - payments.reduce((sum, payment) => sum + payment.amount, 0)
  const after =
    summarize(completed.filter((shift) => !inRange(shift.date))).employer -
    payments
      .filter((payment) => !paymentIds.has(payment.id))
      .reduce((sum, payment) => sum + payment.amount, 0)
  return { removedShifts, removedPayments, removedAllocations, before, after }
}

export async function previewHistoryRemoval(from: string, through: string) {
  return db.transaction('r', tables, () => readHistoryRange(from, through))
}

export async function clearHistoryRange(
  from: string,
  through: string,
  preview: Awaited<ReturnType<typeof previewHistoryRemoval>>,
) {
  await db.transaction('rw', tables, async () => {
    const current = await readHistoryRange(from, through)
    if (JSON.stringify(current) !== JSON.stringify(preview)) {
      throw new Error('История изменилась. Проверьте предварительный расчёт ещё раз.')
    }
    await db.allocations.bulkDelete(current.removedAllocations.map((allocation) => allocation.id))
    await db.payments.bulkDelete(current.removedPayments.map((payment) => payment.id))
    await db.shifts.bulkDelete(current.removedShifts.map((shift) => shift.id))
  })
}
