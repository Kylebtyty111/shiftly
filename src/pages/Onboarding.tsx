import { BrandMark } from '../components/BrandMark'
import { AppSelect, PickerInput } from '../components/controls'
import { useEffect, useState } from 'react'
import { CalendarDays, ShieldCheck, Sparkles } from 'lucide-react'
import { useAppData, useFeedback } from '../app/context'
import { defaultSettings, timestamps, uid, type PayrollRule } from '../domain/model'
import { today, monthStart } from '../domain/dates'
import { workedMinutes } from '../domain/money'
import { Field } from '../components/ui'
import {
  ProfileFields,
  WorkTimeFields,
  EarningsFields,
  ThemeFields,
  PayrollFields,
} from '../components/settingsFields'
import { onboard } from '../services/repository'
export const newRule = (): PayrollRule => ({
  id: uid(),
  effectiveFrom: '1900-01-01',
  advance: {
    paymentDay: 10,
    start: { day: 25, monthOffset: -1 },
    end: { day: 10, monthOffset: 0 },
  },
  salary: { paymentDay: 25, start: { day: 11, monthOffset: 0 }, end: { day: 24, monthOffset: 0 } },
  ...timestamps(),
})
export function Onboarding() {
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  const data = useAppData(),
    { run, busy } = useFeedback()
  const [step, setStep] = useState(0),
    [s, setS] = useState(defaultSettings),
    [anchor, setAnchor] = useState(today()),
    [phase, setPhase] = useState(0)
  const [pattern, setPattern] = useState('2/2'),
    [rule, setRule] = useState(newRule),
    [payroll, setPayroll] = useState(false)
  const titles = [
    'Приятно познакомиться',
    'Найдём ваш ритм',
    'Каждая смена в счёт',
    'Выплаты под контролем',
    'Сделайте Shiftly своим',
  ]
  return (
    <main className="onboarding app">
      <div className="brand">
        <BrandMark />
        <span>shiftly</span>
      </div>
      <div className="onboard-art">
        <div className="art-orbit" />
        <BrandMark className="onboard-logo" />
        <span className="art-star">
          <Sparkles size={23} />
        </span>
      </div>
      <p className="eyebrow">ВАШ РАБОЧИЙ РИТМ, БЕЗ ЛИШНЕГО</p>
      <h1>{titles[step]}</h1>
      <p className="lead">
        {
          [
            'Смены, заработок и свободные дни — в одном спокойном месте.',
            'График рассчитывается автоматически. Отдельные изменения не сдвигают цикл.',
            'Укажите базовые условия. Для каждой смены их можно изменить.',
            'Настройте аванс и зарплату сейчас или вернитесь к ним позже.',
            'Выберите оформление, в котором вам будет комфортно.',
          ][step]
        }
      </p>
      <div className="steps" aria-label={`Шаг ${step + 1} из 5`}>
        {titles.map((_, i) => (
          <span key={i} className={i <= step ? 'filled' : ''} />
        ))}
      </div>
      <form
        onChangeCapture={() => setDirty(true)}
        className="card form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          if (step < 4) {
            if (step === 1) {
              try {
                workedMinutes(s.defaultShiftStart, s.defaultShiftEnd, s.defaultBreakMinutes)
              } catch (e) {
                run(async () => {
                  throw e
                })
                return
              }
            }
            setStep(step + 1)
            return
          }
          const [workDays, restDays] = pattern.split('/').map(Number)
          run(
            () =>
              onboard(
                s,
                {
                  id: uid(),
                  effectiveFrom: '1900-01-01',
                  anchorDate: anchor,
                  anchorPhase: phase,
                  workDays,
                  restDays,
                  ...timestamps(),
                },
                payroll ? rule : undefined,
              ),
            'Добро пожаловать в Shiftly',
          )
        }}
      >
        {step === 0 && <ProfileFields settings={s} onChange={setS} />}
        {step === 1 && (
          <>
            <Field label="Рабочий график">
              <AppSelect
                value={pattern}
                onChange={(e) => {
                  setPattern(e.target.value)
                  setPhase(0)
                }}
              >
                {['1/1', '2/2', '3/3', '5/2'].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </AppSelect>
            </Field>
            <Field label="Опорная дата">
              <PickerInput
                type="date"
                min="1900-01-01"
                max="2200-12-31"
                value={anchor}
                onChange={(e) => setAnchor(e.target.value)}
                required
              />
            </Field>
            <Field label="Позиция этой даты в цикле">
              <AppSelect value={phase} onChange={(e) => setPhase(Number(e.target.value))}>
                {Array.from(
                  { length: pattern.split('/').reduce((a, b) => a + Number(b), 0) },
                  (_, i) => (
                    <option key={i} value={i}>
                      {i < Number(pattern.split('/')[0])
                        ? `Рабочий день ${i + 1}`
                        : `Выходной ${i - Number(pattern.split('/')[0]) + 1}`}
                    </option>
                  ),
                )}
              </AppSelect>
            </Field>
            <WorkTimeFields settings={s} onChange={setS} />
            <p className="muted">
              Продолжительность:{' '}
              {(() => {
                try {
                  return `${workedMinutes(s.defaultShiftStart, s.defaultShiftEnd, s.defaultBreakMinutes) / 60} ч`
                } catch {
                  return 'проверьте перерыв'
                }
              })()}
            </p>
          </>
        )}
        {step === 2 && <EarningsFields settings={s} onChange={setS} />}
        {step === 3 && (
          <>
            <label className="check-row">
              <input
                type="checkbox"
                checked={payroll}
                onChange={(e) => setPayroll(e.target.checked)}
              />
              Настроить расчётные периоды
            </label>
            {payroll ? (
              <PayrollFields rule={rule} onChange={setRule} />
            ) : (
              <p className="muted">
                Можно пропустить. Учёт смен и заработка будет работать; выплаты настроите позднее.
              </p>
            )}
          </>
        )}
        {step === 4 && <ThemeFields settings={s} onChange={setS} />}
        <div className="row actions">
          {step > 0 && (
            <button type="button" className="secondary" onClick={() => setStep(step - 1)}>
              Назад
            </button>
          )}
          <button className="primary" disabled={busy}>
            {step === 4
              ? 'Начать пользоваться'
              : step === 3 && !payroll
                ? 'Пока пропустить'
                : 'Продолжить'}
          </button>
        </div>
      </form>
      <p className="privacy-foot">
        <ShieldCheck size={17} />
        Только на вашем устройстве. Без регистрации.
      </p>
      {data.metadata?.onboardingCompleted && <p>Настройки сохранены</p>}
    </main>
  )
}
