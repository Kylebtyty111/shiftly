import Dexie, { type EntityTable } from 'dexie'
import type {
  Settings,
  Cycle,
  Override,
  Shift,
  PayrollRule,
  Period,
  Payment,
  Allocation,
  Reminder,
  Metadata,
} from '../domain/model'
export class ShiftlyDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>
  cycles!: EntityTable<Cycle, 'id'>
  overrides!: EntityTable<Override, 'id'>
  shifts!: EntityTable<Shift, 'id'>
  rules!: EntityTable<PayrollRule, 'id'>
  periods!: EntityTable<Period, 'id'>
  payments!: EntityTable<Payment, 'id'>
  allocations!: EntityTable<Allocation, 'id'>
  reminders!: EntityTable<Reminder, 'id'>
  metadata!: EntityTable<Metadata, 'id'>
  constructor(name = 'shiftly-v1') {
    super(name)
    this.version(1).stores({
      settings: 'id',
      cycles: 'id, &effectiveFrom',
      overrides: 'id, &date, relatedOverrideId',
      shifts: 'id, &date, completionStatus',
      rules: 'id, &effectiveFrom',
      periods: 'id, startDate, endDateExclusive, expectedPaymentDate, payrollRuleId',
      payments: 'id, paymentDate, paymentType',
      allocations: 'id, paymentId, payrollPeriodId',
      reminders: 'id',
      metadata: 'id',
    })
    this.on('versionchange', () => {
      this.close()
      window.dispatchEvent(new Event('shiftly-db-versionchange'))
    })
  }
}
export const db = new ShiftlyDB()
export const tableNames = [
  'settings',
  'cycles',
  'overrides',
  'shifts',
  'rules',
  'periods',
  'payments',
  'allocations',
  'reminders',
  'metadata',
] as const
