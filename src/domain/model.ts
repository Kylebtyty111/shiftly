import { z } from 'zod'

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const [y, m, d] = s.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d))
    return (
      y >= 1900 &&
      y <= 2200 &&
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    )
  }, 'Некорректная дата')
const id = z.string().min(1).max(100)
const stamp = z.string().datetime()
export const moneySchema = z.number().int().min(0).max(1_000_000_000_000)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const common = { id, createdAt: stamp, updatedAt: stamp }
export const settingsSchema = z
  .object({
    id: z.literal('settings'),
    userName: z.string().max(80),
    currency: z.enum(['RUB', 'USD', 'EUR']),
    dateFormat: z.enum(['long', 'short']),
    defaultHourlyRate: moneySchema,
    defaultCommissionPercent: z.number().int().min(0).max(10000),
    defaultShiftStart: time,
    defaultShiftEnd: time,
    defaultBreakMinutes: z.number().int().min(0).max(1439),
    tipsPaymentMode: z.enum(['direct', 'employer']),
    themeMode: z.enum(['light', 'dark', 'system']),
    accentColor: z.enum(['lavender', 'green', 'peach']),
    createdAt: stamp,
    updatedAt: stamp,
  })
  .strict()
export const cycleSchema = z
  .object({
    ...common,
    effectiveFrom: dateSchema,
    anchorDate: dateSchema,
    workDays: z.number().int().min(1).max(31),
    restDays: z.number().int().min(1).max(31),
    anchorPhase: z.number().int().min(0).max(61),
  })
  .strict()
  .refine((c) => c.anchorPhase < c.workDays + c.restDays, 'Некорректная позиция цикла')
export const overrideSchema = z
  .object({
    ...common,
    date: dateSchema,
    overrideType: z.enum(['extra', 'cancelled', 'moved']),
    relatedDate: dateSchema.optional(),
    relatedOverrideId: id.optional(),
    plannedStart: time.optional(),
    plannedEnd: time.optional(),
    note: z.string().max(2000),
  })
  .strict()
export const shiftSchema = z
  .object({
    ...common,
    date: dateSchema,
    shiftType: z.enum(['work', 'extra', 'moved']),
    completionStatus: z.enum(['completed', 'cancelled']),
    startTime: time,
    endTime: time,
    breakMinutes: z.number().int().min(0).max(1439),
    workedMinutes: z.number().int().min(1).max(1440),
    hourlyRate: moneySchema,
    checkAmount: moneySchema,
    commissionPercent: z.number().int().min(0).max(10000),
    tipsAmount: moneySchema,
    tipsPaymentMode: z.enum(['direct', 'employer']),
    tipsReceived: z.boolean(),
    note: z.string().max(2000),
  })
  .strict()
const boundary = z
  .object({ day: z.number().int().min(1).max(31), monthOffset: z.number().int().min(-2).max(0) })
  .strict()
export const periodDefinitionSchema = z
  .object({ paymentDay: z.number().int().min(1).max(31), start: boundary, end: boundary })
  .strict()
export const ruleSchema = z
  .object({
    ...common,
    effectiveFrom: dateSchema,
    advance: periodDefinitionSchema,
    salary: periodDefinitionSchema,
  })
  .strict()
export const periodSchema = z
  .object({
    ...common,
    payrollRuleId: id,
    type: z.enum(['advance', 'salary']),
    startDate: dateSchema,
    endDateExclusive: dateSchema,
    expectedPaymentDate: dateSchema,
    status: z.enum(['open', 'closed']),
  })
  .strict()
  .refine((p) => p.startDate < p.endDateExclusive, 'Пустой расчётный период')
export const paymentSchema = z
  .object({
    ...common,
    paymentDate: dateSchema,
    paymentType: z.enum(['advance', 'salary', 'other']),
    amount: moneySchema.refine((v) => v > 0),
    note: z.string().max(2000),
  })
  .strict()
export const allocationSchema = z
  .object({
    id,
    paymentId: id,
    payrollPeriodId: id,
    allocatedAmount: moneySchema.refine((v) => v > 0),
  })
  .strict()
export const reminderSchema = z
  .object({
    id: z.enum(['shift', 'fill', 'payment', 'backup']),
    enabled: z.boolean(),
    reminderTime: time,
    offsetMinutes: z.number().int().min(0).max(10080),
  })
  .strict()
export const metadataSchema = z
  .object({
    id: z.literal('metadata'),
    schemaVersion: z.literal(1),
    appVersion: z.string().max(30),
    onboardingCompleted: z.boolean(),
    lastBackupAt: stamp.optional(),
    installHintDismissed: z.boolean(),
  })
  .strict()
export type Settings = z.infer<typeof settingsSchema>
export type Cycle = z.infer<typeof cycleSchema>
export type Override = z.infer<typeof overrideSchema>
export type Shift = z.infer<typeof shiftSchema>
export type PayrollRule = z.infer<typeof ruleSchema>
export type PeriodDefinition = z.infer<typeof periodDefinitionSchema>
export type Period = z.infer<typeof periodSchema>
export type Payment = z.infer<typeof paymentSchema>
export type Allocation = z.infer<typeof allocationSchema>
export type Reminder = z.infer<typeof reminderSchema>
export type Metadata = z.infer<typeof metadataSchema>
export const backupSchema = z
  .object({
    format: z.literal('Shiftly'),
    version: z.literal(1),
    createdAt: stamp,
    settings: z.array(settingsSchema).max(1),
    cycles: z.array(cycleSchema).max(10000),
    overrides: z.array(overrideSchema).max(100000),
    shifts: z.array(shiftSchema).max(100000),
    rules: z.array(ruleSchema).max(10000),
    periods: z.array(periodSchema).max(100000),
    payments: z.array(paymentSchema).max(100000),
    allocations: z.array(allocationSchema).max(100000),
    reminders: z.array(reminderSchema).max(4),
    metadata: z.array(metadataSchema).length(1),
  })
  .strict()
export type Backup = z.infer<typeof backupSchema>
export const uid = () => crypto.randomUUID()
export const timestamps = () => ({
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
})
export const defaultSettings = (): Settings => ({
  id: 'settings',
  userName: '',
  currency: 'RUB',
  dateFormat: 'long',
  defaultHourlyRate: 0,
  defaultCommissionPercent: 0,
  defaultShiftStart: '10:00',
  defaultShiftEnd: '22:00',
  defaultBreakMinutes: 0,
  tipsPaymentMode: 'direct',
  themeMode: 'system',
  accentColor: 'lavender',
  ...timestamps(),
})
