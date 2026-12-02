import 'fake-indexeddb/auto'
import { beforeEach, afterAll, describe, expect, it } from 'vitest'
import { db } from '../database/db'
import {
  defaultSettings,
  timestamps,
  type Shift,
  type Backup,
  type PayrollRule,
} from '../domain/model'
import { exportData, importData, validateBackup } from '../services/backup'
import { clearHistoryRange, previewHistoryRemoval } from '../services/history'
import {
  initialize,
  moveShift,
  undoMove,
  setDay,
  saveShift,
  saveSettings,
  startCycle,
  savePayment,
  saveRule,
  ensurePeriods,
  removeExtra,
  savePlannedTime,
} from '../services/repository'
import { today, dayAdd, monthStart } from '../domain/dates'
const shift: Shift = {
  id: 's',
  date: '2024-01-01',
  shiftType: 'work',
  completionStatus: 'completed',
  startTime: '10:00',
  endTime: '22:00',
  breakMinutes: 0,
  workedMinutes: 720,
  hourlyRate: 30000,
  checkAmount: 0,
  commissionPercent: 0,
  tipsAmount: 0,
  tipsPaymentMode: 'direct',
  tipsReceived: false,
  note: '<img src=x onerror=alert(1)>',
  ...timestamps(),
}
beforeEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
  })
  await initialize()
  await db.settings.put(defaultSettings())
  await db.cycles.put({
    id: 'cycle',
    effectiveFrom: '1900-01-01',
    anchorDate: '2024-01-01',
    anchorPhase: 0,
    workDays: 2,
    restDays: 2,
    ...timestamps(),
  })
  await db.metadata.update('metadata', { onboardingCompleted: true })
})
afterAll(() => db.close())
describe('Очистка истории по месяцам', () => {
  it('удаляет записи на обеих границах диапазона и распределения только удалённых выплат', async () => {
    await saveRule(payrollRule())
    const periods = await db.periods.toArray()
    const payment = {
      id: 'jan',
      paymentDate: '2024-01-31',
      paymentType: 'salary' as const,
      amount: 10000,
      note: '',
      ...timestamps(),
    }
    await savePayment(payment, [
      { id: 'a', paymentId: 'jan', payrollPeriodId: periods[0].id, allocatedAmount: 4000 },
      { id: 'b', paymentId: 'jan', payrollPeriodId: periods[1].id, allocatedAmount: 6000 },
    ])
    await savePayment({ ...payment, id: 'mar', paymentDate: '2024-03-01' }, [
      { id: 'c', paymentId: 'mar', payrollPeriodId: periods[0].id, allocatedAmount: 10000 },
    ])
    await db.shifts.bulkAdd([
      shift,
      { ...shift, id: 'feb', date: '2024-02-29' },
      { ...shift, id: 'outside', date: '2024-03-01' },
    ])
    await setDay('2024-01-03', 'extra')
    const preview = await previewHistoryRemoval('2024-01', '2024-02')
    expect(preview.removedShifts.map((entry) => entry.id).sort()).toEqual(['feb', 's'])
    expect(preview.before).toBe(1060000)
    expect(preview.after).toBe(350000)
    await clearHistoryRange('2024-01', '2024-02', preview)
    expect(await db.shifts.toCollection().primaryKeys()).toEqual(['outside'])
    expect(await db.payments.toCollection().primaryKeys()).toEqual(['mar'])
    expect(await db.allocations.toCollection().primaryKeys()).toEqual(['c'])
    expect(await db.overrides.count()).toBe(1)
    expect(await db.cycles.count()).toBe(1)
    expect(await db.periods.count()).toBe(periods.length)
    await expect(exportData()).resolves.toBeDefined()
  })

  it('отказывается удалять записи, изменившиеся после просмотра', async () => {
    await db.shifts.add(shift)
    const preview = await previewHistoryRemoval('2024-01', '2024-01')
    await db.shifts.update(shift.id, { note: 'Новая заметка' })
    await expect(clearHistoryRange('2024-01', '2024-01', preview)).rejects.toThrow(
      'История изменилась',
    )
    expect((await db.shifts.get(shift.id))?.note).toBe('Новая заметка')
  })

  it('отклоняет обратный диапазон месяцев', async () => {
    await expect(previewHistoryRemoval('2024-02', '2024-01')).rejects.toThrow()
  })
})
describe('Планирование подработки', () => {
  it('убирает случайную подработку полностью и возвращает выходной', async () => {
    await setDay('2024-01-03', 'extra')
    await removeExtra('2024-01-03')
    expect(await db.overrides.where('date').equals('2024-01-03').count()).toBe(0)
    expect(await db.shifts.count()).toBe(0)
  })
  it('убирает ранее отменённую подработку без красной отметки', async () => {
    await setDay('2024-01-03', 'extra')
    await setDay('2024-01-03', 'cancel')
    await removeExtra('2024-01-03')
    expect(await db.overrides.count()).toBe(0)
  })
  it('не удаляет финансовую запись при попытке убрать подработку', async () => {
    await setDay('2024-01-03', 'extra')
    await saveShift({ ...shift, date: '2024-01-03' })
    await expect(removeExtra('2024-01-03')).rejects.toThrow()
    expect(await db.shifts.count()).toBe(1)
    expect(await db.overrides.count()).toBe(1)
  })
  it('сохраняет время подработки независимо от стандартного и не начисляет заработок', async () => {
    await setDay('2024-01-03', 'extra', { start: '15:00', end: '23:30' })
    await savePlannedTime('2024-01-03', '18:00', '02:00')
    await saveSettings({
      ...defaultSettings(),
      defaultShiftStart: '09:00',
      defaultShiftEnd: '17:00',
    })
    const override = await db.overrides.where('date').equals('2024-01-03').first()
    expect(override?.plannedStart).toBe('18:00')
    expect(override?.plannedEnd).toBe('02:00')
    expect(await db.shifts.count()).toBe(0)
    const copy = await exportData()
    await importData(copy)
    expect((await db.overrides.get(override!.id))?.plannedStart).toBe('18:00')
  })
  it('отклоняет неправильное время атомарно', async () => {
    await expect(setDay('2024-01-03', 'extra', { start: '27:00', end: '22:00' })).rejects.toThrow()
    expect(await db.overrides.count()).toBe(0)
  })
  it('перенос и обратный перенос сохраняют время подработки', async () => {
    await setDay('2024-01-03', 'extra', { start: '15:00', end: '23:00' })
    await moveShift('2024-01-03', '2024-01-04')
    await undoMove('2024-01-03')
    expect((await db.overrides.where('date').equals('2024-01-03').first())?.plannedStart).toBe(
      '15:00',
    )
  })
})
const payrollRule = (): PayrollRule => ({
  id: 'rule',
  effectiveFrom: '1900-01-01',
  advance: { paymentDay: 10, start: { day: 25, monthOffset: -1 }, end: { day: 9, monthOffset: 0 } },
  salary: { paymentDay: 25, start: { day: 10, monthOffset: 0 }, end: { day: 24, monthOffset: 0 } },
  ...timestamps(),
})
describe('История правил и распределение выплат', () => {
  it('генерация периодов повторяется без дубликатов', async () => {
    await saveRule(payrollRule())
    const count = await db.periods.count()
    await ensurePeriods()
    expect(await db.periods.count()).toBe(count)
    expect(count).toBeGreaterThan(20)
  })
  it('новые правила заменяют будущие пустые периоды и сохраняют старые', async () => {
    const rule = payrollRule()
    await saveRule(rule)
    const old = await db.periods.toArray()
    const boundary = old
      .filter((p) => p.startDate > today())
      .map((p) => p.startDate)
      .sort()[0]
    const retained = old.filter((p) => p.startDate < boundary)
    await saveRule({
      ...rule,
      id: 'new-rule',
      effectiveFrom: boundary,
      salary: { ...rule.salary, paymentDay: 26 },
    })
    expect(await db.rules.count()).toBe(2)
    const next = await db.periods.toArray()
    for (const p of retained)
      expect(
        next.some(
          (n) =>
            n.id === p.id &&
            n.startDate === p.startDate &&
            n.endDateExclusive === p.endDateExclusive,
        ),
      ).toBe(true)
    expect(
      next.filter((p) => p.startDate >= boundary).every((p) => p.payrollRuleId === 'new-rule'),
    ).toBe(true)
  })
  it('пересечение новой границы с существующим периодом отклоняется атомарно', async () => {
    const rule = payrollRule()
    await saveRule(rule)
    const periods = await db.periods.toArray()
    const boundary = periods
      .filter((p) => p.startDate > today())
      .map((p) => p.startDate)
      .sort()[0]
    await expect(
      saveRule({ ...rule, id: 'new-rule', effectiveFrom: dayAdd(boundary, 1) }),
    ).rejects.toThrow()
    expect(await db.rules.count()).toBe(1)
    expect(await db.periods.toArray()).toEqual(periods)
  })
  it('сохраняет одну выплату с двумя точными распределениями', async () => {
    await saveRule(payrollRule())
    const periods = await db.periods.toArray()
    const p = {
      id: 'pay',
      paymentDate: today(),
      paymentType: 'other' as const,
      amount: 1000,
      note: '',
      ...timestamps(),
    }
    await savePayment(p, [
      { id: 'a', paymentId: 'pay', payrollPeriodId: periods[0].id, allocatedAmount: 300 },
      { id: 'b', paymentId: 'pay', payrollPeriodId: periods[1].id, allocatedAmount: 700 },
    ])
    expect(await db.payments.count()).toBe(1)
    expect(await db.allocations.count()).toBe(2)
    const copy = await exportData()
    expect(() => validateBackup(copy)).not.toThrow()
    expect(() =>
      validateBackup({
        ...copy,
        periods: [
          {
            ...copy.periods[0],
            expectedPaymentDate: dayAdd(copy.periods[0].expectedPaymentDate, 1),
          },
          ...copy.periods.slice(1),
        ],
      }),
    ).toThrow()
  })
})
describe('Транзакции и история IndexedDB', () => {
  it('повторная инициализация безопасна', async () => {
    await Promise.all([initialize(), initialize()])
    expect(await db.metadata.count()).toBe(1)
  })
  it('переносит вместе с финансами и отменяет перенос', async () => {
    await db.shifts.add(shift)
    await moveShift('2024-01-01', '2024-01-03')
    expect((await db.shifts.get('s'))?.date).toBe('2024-01-03')
    expect(await db.overrides.count()).toBe(2)
    await undoMove('2024-01-01')
    expect((await db.shifts.get('s'))?.date).toBe('2024-01-01')
    expect(await db.overrides.count()).toBe(0)
  })
  it('конфликт переноса не меняет базу', async () => {
    await db.shifts.add(shift)
    await expect(moveShift('2024-01-01', '2024-01-02')).rejects.toThrow()
    expect((await db.shifts.get('s'))?.date).toBe('2024-01-01')
    expect(await db.overrides.count()).toBe(0)
  })
  it('отмена сохраняет запись и восстановление возвращает её', async () => {
    await db.shifts.add(shift)
    await setDay(shift.date, 'cancel')
    expect((await db.shifts.get('s'))?.completionStatus).toBe('cancelled')
    expect((await db.shifts.get('s'))?.hourlyRate).toBe(30000)
    await setDay(shift.date, 'restore')
    expect((await db.shifts.get('s'))?.completionStatus).toBe('completed')
  })
  it('восстанавливает подработку после отмены', async () => {
    await setDay('2024-01-03', 'extra')
    await setDay('2024-01-03', 'cancel')
    await setDay('2024-01-03', 'restore')
    expect((await db.overrides.where('date').equals('2024-01-03').first())?.overrideType).toBe(
      'extra',
    )
  })
  it('не меняет историческую ставку из настроек', async () => {
    await saveShift(shift)
    await saveSettings({ ...defaultSettings(), defaultHourlyRate: 90000 })
    expect((await db.shifts.get('s'))?.hourlyRate).toBe(30000)
  })
  it('не допускает дубль смены', async () => {
    await saveShift(shift)
    await expect(saveShift({ ...shift, id: 'duplicate' })).rejects.toThrow()
    expect(await db.shifts.count()).toBe(1)
  })
  it('не позволяет считать будущую смену отработанной', async () =>
    await expect(saveShift({ ...shift, date: dayAdd(today(), 1) })).rejects.toThrow())
  it('новый цикл сохраняет прошлые смены и исключения', async () => {
    await db.shifts.add(shift)
    await setDay('2024-01-03', 'extra')
    await startCycle(
      {
        id: 'new',
        effectiveFrom: today(),
        anchorDate: today(),
        anchorPhase: 1,
        workDays: 3,
        restDays: 3,
        ...timestamps(),
      },
      [],
    )
    expect(await db.cycles.count()).toBe(2)
    expect((await db.shifts.get('s'))?.hourlyRate).toBe(30000)
    expect(await db.overrides.count()).toBe(1)
  })
  it('не сохраняет выплату с неверным распределением', async () => {
    await expect(
      savePayment(
        {
          id: 'p',
          paymentDate: today(),
          paymentType: 'advance',
          amount: 1000,
          note: '',
          ...timestamps(),
        },
        [],
      ),
    ).rejects.toThrow()
    expect(await db.payments.count()).toBe(0)
  })
})
describe('Проверка и восстановление резервных копий', () => {
  it('экспорт и импорт сохраняют все записи и текст без исполнения', async () => {
    await db.shifts.add(shift)
    const backup = await exportData()
    await db.shifts.clear()
    await importData(backup)
    expect(await db.shifts.get('s')).toEqual(shift)
  })
  it('неизвестная схема оставляет старые записи', async () => {
    await db.shifts.add(shift)
    const backup = await exportData()
    await expect(importData({ ...backup, version: 99 })).rejects.toThrow()
    expect(await db.shifts.get('s')).toEqual(shift)
  })
  it('отрицательная сумма оставляет старую базу', async () => {
    await db.shifts.add(shift)
    const b = await exportData()
    await expect(importData({ ...b, shifts: [{ ...shift, hourlyRate: -1 }] })).rejects.toThrow()
    expect(await db.shifts.get('s')).toEqual(shift)
  })
  it('дубли дат и оборванные связи отвергаются', async () => {
    const b = await exportData()
    expect(() => validateBackup({ ...b, shifts: [shift, { ...shift, id: 'duplicate' }] })).toThrow()
    expect(() =>
      validateBackup({
        ...b,
        overrides: [
          {
            id: 'o',
            date: today(),
            overrideType: 'moved',
            relatedOverrideId: 'missing',
            note: '',
            ...timestamps(),
          },
        ],
      }),
    ).toThrow()
  })
  it('ошибка записи после очистки откатывает всю транзакцию', async () => {
    await db.shifts.add(shift)
    const b = await exportData()
    const incoming: Backup = { ...b, shifts: [{ ...shift, id: 'fail' }] }
    const fail = (_key: unknown, obj: Shift) => {
      if (obj.id === 'fail') throw new Error('simulated storage failure')
    }
    db.shifts.hook('creating', fail)
    try {
      await expect(importData(incoming)).rejects.toThrow()
      expect(await db.shifts.get('s')).toEqual(shift)
      expect(await db.settings.count()).toBe(1)
    } finally {
      db.shifts.hook('creating').unsubscribe(fail)
    }
  })
})
