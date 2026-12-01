import { AppSelect, PickerInput } from '../components/controls'
import { useState } from 'react'
import { useAppData, useFeedback } from '../app/context'
import { Field } from '../components/ui'
import { MoneyField } from '../components/settingsFields'
import { uid, timestamps, type Shift } from '../domain/model'
import { decimalUnits, earnings, money, workedMinutes } from '../domain/money'
import { dateLabel, today } from '../domain/dates'
import { saveShift } from '../services/repository'
export function ShiftForm({ date, done }: { date: string; done: () => void }) {
  const { settings: s, shifts, overrides } = useAppData(),
    { run, busy } = useFeedback()
  const old = shifts.find((s) => s.date === date)
  const plan = overrides.find((o) => o.date === date)
  const [shift, setShift] = useState<Shift>(
    () =>
      old || {
        id: uid(),
        date,
        shiftType: 'work',
        completionStatus: 'completed',
        startTime: plan?.plannedStart || s.defaultShiftStart,
        endTime: plan?.plannedEnd || s.defaultShiftEnd,
        breakMinutes: s.defaultBreakMinutes,
        workedMinutes: Math.max(
          1,
          workedMinutes(
            plan?.plannedStart || s.defaultShiftStart,
            plan?.plannedEnd || s.defaultShiftEnd,
            0,
          ) - s.defaultBreakMinutes,
        ),
        hourlyRate: s.defaultHourlyRate,
        checkAmount: 0,
        commissionPercent: s.defaultCommissionPercent,
        tipsAmount: 0,
        tipsPaymentMode: s.tipsPaymentMode,
        tipsReceived: false,
        note: '',
        ...timestamps(),
      },
  )
  const [mode, setMode] = useState('time'),
    [hours, setHours] = useState(String(shift.workedMinutes / 60))
  let minutes = shift.workedMinutes,
    error = ''
  try {
    minutes =
      mode === 'time'
        ? workedMinutes(shift.startTime, shift.endTime, shift.breakMinutes)
        : decimalUnits(hours, 60)
    if (minutes <= 0 || minutes > 1440)
      throw new Error('Продолжительность должна быть от 1 минуты до 24 часов.')
  } catch (e) {
    error = (e as Error).message
  }
  const computed = earnings({ ...shift, workedMinutes: minutes })
  const change = (partial: Partial<Shift>) => setShift((v) => ({ ...v, ...partial }))
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (error) return
        if (
          await run(
            () => saveShift({ ...shift, completionStatus: 'completed', workedMinutes: minutes }),
            'Смена сохранена',
          )
        )
          done()
      }}
    >
      <div className="section-note">
        <strong>{dateLabel(date, 'EEEE, d MMMM')}</strong>
        <p>Условия сохраняются в этой смене и не зависят от будущих настроек.</p>
      </div>
      <Field label="Рабочее время">
        <AppSelect value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="time">По времени начала и окончания</option>
          <option value="manual">Количество часов вручную</option>
        </AppSelect>
      </Field>
      <div className="two">
        <Field label="Начало">
          <PickerInput
            type="time"
            value={shift.startTime}
            onChange={(e) => change({ startTime: e.target.value })}
            required
          />
        </Field>
        <Field label="Окончание">
          <PickerInput
            type="time"
            value={shift.endTime}
            onChange={(e) => change({ endTime: e.target.value })}
            required
          />
        </Field>
      </div>
      {mode === 'time' ? (
        <Field label="Неоплачиваемый перерыв, минут">
          <input
            type="number"
            min="0"
            max="1439"
            value={shift.breakMinutes}
            onChange={(e) => change({ breakMinutes: Number(e.target.value) })}
            required
          />
        </Field>
      ) : (
        <Field label="Фактически отработано, часов" hint="Укажите время уже за вычетом перерыва.">
          <input
            type="number"
            inputMode="decimal"
            min="0.02"
            max="24"
            step="0.01"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            required
          />
        </Field>
      )}
      <p className={error ? 'error' : 'muted'}>
        {error ||
          `Рабочее время: ${Math.floor(minutes / 60)} ч ${minutes % 60} мин${shift.endTime <= shift.startTime ? ' · окончание на следующий день' : ''}`}
      </p>
      <MoneyField
        label="Часовая ставка"
        value={shift.hourlyRate}
        onChange={(n) => change({ hourlyRate: n })}
      />
      <MoneyField
        label="Общая сумма чеков"
        value={shift.checkAmount}
        onChange={(n) => change({ checkAmount: n })}
      />
      <MoneyField
        label="Процент от чеков"
        value={shift.commissionPercent}
        max={100}
        onChange={(n) => change({ commissionPercent: n })}
      />
      <MoneyField
        label="Чаевые"
        value={shift.tipsAmount}
        onChange={(n) => change({ tipsAmount: n })}
      />
      <Field label="Способ получения чаевых">
        <AppSelect
          value={shift.tipsPaymentMode}
          onChange={(e) => change({ tipsPaymentMode: e.target.value as Shift['tipsPaymentMode'] })}
        >
          <option value="direct">Напрямую после смены</option>
          <option value="employer">От работодателя с выплатой</option>
        </AppSelect>
      </Field>
      {shift.tipsPaymentMode === 'direct' && (
        <label className="check-row">
          <input
            type="checkbox"
            checked={shift.tipsReceived}
            onChange={(e) => change({ tipsReceived: e.target.checked })}
          />
          Чаевые уже получены
        </label>
      )}
      <Field label="Заметка">
        <textarea
          value={shift.note}
          maxLength={2000}
          rows={3}
          onChange={(e) => change({ note: e.target.value })}
          placeholder="Что запомнилось в этой смене?"
        />
      </Field>
      <div className="card tinted breakdown">
        <div>
          <span>Почасовой заработок</span>
          <b>{money(computed.hourly, s.currency)}</b>
        </div>
        <div>
          <span>Процент от чеков</span>
          <b>{money(computed.commission, s.currency)}</b>
        </div>
        <div>
          <span>Чаевые</span>
          <b>{money(computed.tips, s.currency)}</b>
        </div>
        <div>
          <span>От работодателя</span>
          <b>{money(computed.employer, s.currency)}</b>
        </div>
        <div className="total">
          <span>Итого за смену</span>
          <strong>{money(computed.total, s.currency)}</strong>
        </div>
      </div>
      {date > today() && (
        <p className="error">Будущая смена ещё не может считаться отработанной.</p>
      )}
      <button className="primary full" disabled={busy || !!error || date > today()}>
        Сохранить смену
      </button>
    </form>
  )
}
