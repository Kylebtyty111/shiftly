import { db } from '../database/db'
import type {
  Cycle,
  Settings,
  PayrollRule,
  Shift,
  Payment,
  Allocation,
  Override,
} from '../domain/model'
import {
  cycleSchema,
  settingsSchema,
  ruleSchema,
  shiftSchema,
  paymentSchema,
  allocationSchema,
  dateSchema,
  overrideSchema,
  uid,
  timestamps,
} from '../domain/model'
import { today, monthStart, monthAdd, dayAdd, dateRange } from '../domain/dates'
import { scheduleDay } from '../domain/schedule'
import { previewRule, validatePeriods, validateRule, validateAllocations } from '../domain/payroll'
import { summarize } from '../domain/money'

export async function initialize() {
  await db.transaction('rw', db.metadata, async () => {
    if (!(await db.metadata.get('metadata')))
      await db.metadata.add({
        id: 'metadata',
        schemaVersion: 1,
        appVersion: '1.0.0',
        onboardingCompleted: false,
        installHintDismissed: false,
      })
  })
}
export async function onboard(settings: Settings, cycle: Cycle, rule?: PayrollRule) {
  settingsSchema.parse(settings)
  cycleSchema.parse(cycle)
  if (rule) {
    ruleSchema.parse(rule)
    validateRule(rule)
  }
  await db.transaction('rw', db.tables, async () => {
    if ((await db.metadata.get('metadata'))?.onboardingCompleted)
      throw new Error('Настройка уже завершена. Перезагрузите приложение.')
    await db.settings.put(settings)
    await db.cycles.put(cycle)
    if (rule) await db.rules.put(rule)
    await db.reminders.bulkPut(
      (['shift', 'fill', 'payment', 'backup'] as const).map((id) => ({
        id,
        enabled: true,
        reminderTime: '09:00',
        offsetMinutes: id === 'shift' ? 60 : id === 'fill' ? 30 : 0,
      })),
    )
    await db.metadata.update('metadata', { onboardingCompleted: true })
  })
  await ensurePeriods()
}
export async function saveSettings(settings: Settings) {
  await db.settings.put(settingsSchema.parse({ ...settings, updatedAt: new Date().toISOString() }))
}
export async function saveShift(shift: Shift) {
  shiftSchema.parse(shift)
  if (shift.date > today())
    throw new Error('Будущую смену можно планировать, но нельзя учитывать как отработанную.')
  await db.transaction('rw', [db.shifts, db.cycles, db.overrides], async () => {
    const existing = await db.shifts.where('date').equals(shift.date).first()
    if (existing && existing.id !== shift.id)
      throw new Error('За эту дату уже сохранена смена. Откройте её заново.')
    const state = scheduleDay(
      shift.date,
      await db.cycles.toArray(),
      await db.overrides.toArray(),
      await db.shifts.toArray(),
    )
    if (!state.isWork) throw new Error('Сначала добавьте или восстановите смену на эту дату.')
    summarize([...(await db.shifts.toArray()).filter((s) => s.id !== shift.id), shift])
    await db.shifts.put({
      ...shift,
      shiftType: state.type as Shift['shiftType'],
      updatedAt: new Date().toISOString(),
    })
  })
}
export async function setDay(
  date: string,
  action: 'extra' | 'cancel' | 'restore',
  plan?: { start: string; end: string },
) {
  dateSchema.parse(date)
  await db.transaction('rw', [db.shifts, db.cycles, db.overrides, db.settings], async () => {
    const state = scheduleDay(
      date,
      await db.cycles.toArray(),
      await db.overrides.toArray(),
      await db.shifts.toArray(),
    )
    if (state.override?.relatedOverrideId)
      throw new Error('Для связанного переноса используйте «Отменить перенос» на исходной дате.')
    if (action === 'restore') {
      if (state.override?.note === 'extra')
        await db.overrides.put({
          id: state.override.id,
          date,
          overrideType: 'extra',
          plannedStart: state.override.plannedStart,
          plannedEnd: state.override.plannedEnd,
          note: '',
          ...timestamps(),
        })
      else if (state.override) await db.overrides.delete(state.override.id)
      if (state.shift)
        await db.shifts.update(state.shift.id, {
          completionStatus: 'completed',
          updatedAt: new Date().toISOString(),
        })
    } else {
      if (action === 'extra' && state.isWork) throw new Error('На эту дату уже назначена смена.')
      const settings = await db.settings.get('settings')
      await db.overrides.put(
        overrideSchema.parse({
          id: state.override?.id || uid(),
          date,
          overrideType: action === 'cancel' ? 'cancelled' : 'extra',
          note: action === 'cancel' ? state.type : '',
          plannedStart: plan?.start || state.override?.plannedStart || settings?.defaultShiftStart,
          plannedEnd: plan?.end || state.override?.plannedEnd || settings?.defaultShiftEnd,
          ...timestamps(),
        }),
      )
      if (action === 'cancel' && state.shift)
        await db.shifts.update(state.shift.id, {
          completionStatus: 'cancelled',
          updatedAt: new Date().toISOString(),
        })
    }
  })
}
export async function removeExtra(date: string) {
  await db.transaction('rw', [db.shifts, db.overrides], async () => {
    const override = await db.overrides.where('date').equals(date).first()
    if (
      !override ||
      override.relatedOverrideId ||
      !(
        override.overrideType === 'extra' ||
        (override.overrideType === 'cancelled' && override.note === 'extra')
      )
    )
      throw new Error('На этой дате нет отдельной подработки.')
    if (await db.shifts.where('date').equals(date).count())
      throw new Error(
        'У смены уже есть сохранённые данные. Чтобы сохранить заработок и историю, используйте отмену смены.',
      )
    await db.overrides.delete(override.id)
  })
}
export async function savePlannedTime(date: string, start: string, end: string) {
  await db.transaction('rw', [db.shifts, db.overrides, db.cycles], async () => {
    const state = scheduleDay(
      date,
      await db.cycles.toArray(),
      await db.overrides.toArray(),
      await db.shifts.toArray(),
    )
    if (!state.isWork || !state.override)
      throw new Error('Сначала добавьте подработку на эту дату.')
    if (state.shift) throw new Error('Смена уже заполнена. Измените время в её финансовой записи.')
    await db.overrides.put(
      overrideSchema.parse({
        ...state.override,
        plannedStart: start,
        plannedEnd: end,
        updatedAt: new Date().toISOString(),
      }),
    )
  })
}
export async function moveShift(from: string, to: string) {
  if (from === to) throw new Error('Выберите другую дату.')
  await db.transaction('rw', [db.shifts, db.cycles, db.overrides], async () => {
    const cycles = await db.cycles.toArray(),
      overrides = await db.overrides.toArray(),
      shifts = await db.shifts.toArray()
    const source = scheduleDay(from, cycles, overrides, shifts),
      target = scheduleDay(to, cycles, overrides, shifts)
    if (!source.isWork || source.override?.relatedOverrideId)
      throw new Error('Эту смену нельзя перенести повторно. Сначала отмените предыдущий перенос.')
    if (target.isWork || target.shift || target.override)
      throw new Error('Целевая дата занята. Выберите свободный выходной без ручных изменений.')
    if (source.shift && to > today())
      throw new Error('Заполненную смену нельзя перенести в будущее.')
    const a = uid(),
      b = uid()
    // Preserve the original override so undo restores the original day kind.
    const sourceOverride: Override = {
      id: source.override?.id || a,
      date: from,
      overrideType: 'cancelled',
      relatedDate: to,
      relatedOverrideId: b,
      note: source.type,
      plannedStart: source.override?.plannedStart,
      plannedEnd: source.override?.plannedEnd,
      ...timestamps(),
    }
    const targetOverride: Override = {
      id: b,
      date: to,
      overrideType: 'moved',
      plannedStart: source.override?.plannedStart,
      plannedEnd: source.override?.plannedEnd,
      relatedDate: from,
      relatedOverrideId: sourceOverride.id,
      note: '',
      ...timestamps(),
    }
    await db.overrides.bulkPut([sourceOverride, targetOverride])
    if (source.shift)
      await db.shifts.update(source.shift.id, {
        date: to,
        shiftType: 'moved',
        updatedAt: new Date().toISOString(),
      })
  })
}
export async function undoMove(date: string) {
  await db.transaction('rw', [db.shifts, db.overrides], async () => {
    const source = await db.overrides.where('date').equals(date).first()
    if (
      !source ||
      source.overrideType !== 'cancelled' ||
      !source.relatedDate ||
      !source.relatedOverrideId
    )
      throw new Error('Откройте исходную дату переноса.')
    const shifted = await db.shifts.where('date').equals(source.relatedDate).first()
    if (shifted && date > today()) throw new Error('Нельзя вернуть отработанную смену в будущее.')
    if (shifted)
      await db.shifts.update(shifted.id, {
        date,
        shiftType: source.note === 'extra' ? 'extra' : 'work',
        updatedAt: new Date().toISOString(),
      })
    await db.overrides.delete(source.relatedOverrideId)
    if (source.note === 'extra')
      await db.overrides.put({
        id: source.id,
        date,
        overrideType: 'extra',
        plannedStart: source.plannedStart,
        plannedEnd: source.plannedEnd,
        note: '',
        ...timestamps(),
      })
    else await db.overrides.delete(source.id)
  })
}
export async function startCycle(cycle: Cycle, removeIds: string[]) {
  cycleSchema.parse(cycle)
  if (cycle.effectiveFrom < today())
    throw new Error('Новый график можно начать сегодня или в будущем. История остаётся неизменной.')
  await db.transaction('rw', [db.cycles, db.overrides, db.shifts], async () => {
    const overrides = await db.overrides.toArray(),
      shifts = await db.shifts.toArray()
    if (await db.cycles.where('effectiveFrom').equals(cycle.effectiveFrom).count())
      throw new Error('На эту дату уже начинается цикл. Выберите следующую дату.')
    const selected = overrides.filter((o) => removeIds.includes(o.id))
    if (
      selected.some(
        (o) =>
          o.date < cycle.effectiveFrom ||
          o.relatedOverrideId ||
          shifts.some((s) => s.date === o.date),
      )
    )
      throw new Error('Нельзя удалить исключение с данными или связанным переносом.')
    await db.cycles.add(cycle)
    await db.overrides.bulkDelete(selected.map((o) => o.id))
  })
}
export async function ensurePeriods() {
  await db.transaction('rw', [db.rules, db.periods, db.shifts], async () => {
    const rules = (await db.rules.toArray()).sort((a, b) =>
      a.effectiveFrom.localeCompare(b.effectiveFrom),
    )
    if (!rules.length) return
    const existing = await db.periods.toArray(),
      shifts = await db.shifts.toArray()
    await db.periods.bulkPut(
      existing
        .filter((p) => p.status === 'open' && p.endDateExclusive <= today())
        .map((p) => ({ ...p, status: 'closed' as const, updatedAt: new Date().toISOString() })),
    )
    const first = [today(), ...shifts.map((s) => s.date)].sort()[0]
    const start = monthAdd(monthStart(first), -1),
      end = monthAdd(monthStart(today()), 13)
    const months = dateRange(start, end).filter((d) => d.endsWith('-01'))
    const candidates = months.flatMap((month) =>
      rules.flatMap((rule, index) =>
        previewRule(rule, month, 1).filter(
          (p) =>
            p.startDate >= rule.effectiveFrom &&
            (!rules[index + 1] || p.startDate < rules[index + 1].effectiveFrom),
        ),
      ),
    )
    const newPeriods = candidates
      .filter((p) => !existing.some((e) => e.id === p.id))
      .map((p) => ({
        ...p,
        status: p.endDateExclusive <= today() ? ('closed' as const) : ('open' as const),
      }))
    validatePeriods([...existing, ...newPeriods])
    await db.periods.bulkPut(newPeriods)
  })
}
export async function saveRule(rule: PayrollRule) {
  ruleSchema.parse(rule)
  validateRule(rule)
  if (rule.effectiveFrom < today() && (await db.rules.count()))
    throw new Error('Новые правила могут действовать только с сегодняшней или будущей даты.')
  await db.transaction('rw', [db.rules, db.periods, db.shifts, db.allocations], async () => {
    const existing = await db.periods.toArray()
    if (
      existing.some(
        (p) => p.startDate < rule.effectiveFrom && p.endDateExclusive > rule.effectiveFrom,
      )
    )
      throw new Error(
        'Выберите начало после окончания существующего периода, чтобы сохранить его историю.',
      )
    const replaced = existing.filter((p) => p.startDate >= rule.effectiveFrom)
    const allocated = await db.allocations.toArray(),
      shifts = await db.shifts.toArray()
    if (
      replaced.some(
        (p) =>
          p.status === 'closed' ||
          allocated.some((a) => a.payrollPeriodId === p.id) ||
          shifts.some((s) => s.date >= p.startDate && s.date < p.endDateExclusive),
      )
    )
      throw new Error(
        'Нельзя заменить период с выплатами или сменами. Выберите более позднюю границу.',
      )
    await db.periods.bulkDelete(replaced.map((p) => p.id))
    await db.rules.add(rule)
    await ensurePeriods()
  })
}
export async function savePayment(payment: Payment, allocations: Allocation[]) {
  paymentSchema.parse(payment)
  allocations.forEach((a) => allocationSchema.parse(a))
  if (payment.paymentDate > today())
    throw new Error('Нельзя зарегистрировать будущую выплату как полученную.')
  await db.transaction('rw', [db.payments, db.allocations, db.periods], async () => {
    validateAllocations(payment, allocations, await db.periods.toArray())
    const payments = await db.payments.toArray()
    if (
      !Number.isSafeInteger(
        payments
          .filter((p) => p.id !== payment.id)
          .reduce((sum, p) => sum + p.amount, payment.amount),
      )
    )
      throw new Error('Общая сумма выплат превышает предел точного расчёта.')
    await db.allocations.where('paymentId').equals(payment.id).delete()
    await db.payments.put(payment)
    await db.allocations.bulkPut(allocations)
  })
}
export async function deletePayment(id: string) {
  await db.transaction('rw', [db.payments, db.allocations], async () => {
    await db.allocations.where('paymentId').equals(id).delete()
    await db.payments.delete(id)
  })
}
