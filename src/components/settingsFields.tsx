import { BrandMark } from './BrandMark'
import { AppSelect, PickerInput } from './controls'
import type { Settings, PayrollRule, PeriodDefinition } from '../domain/model'
import { Field } from './ui'
import { decimal, decimalUnits } from '../domain/money'

export function ProfileFields({
  settings: s,
  onChange,
}: {
  settings: Settings
  onChange: (s: Settings) => void
}) {
  return (
    <div className="form-grid">
      <Field label="Как вас зовут?" hint="Необязательно. Имя хранится только на этом устройстве.">
        <input
          value={s.userName}
          onChange={(e) => onChange({ ...s, userName: e.target.value })}
          maxLength={80}
          autoComplete="off"
          placeholder="Ваше имя"
        />
      </Field>
      <Field label="Валюта">
        <AppSelect
          value={s.currency}
          onChange={(e) => onChange({ ...s, currency: e.target.value as Settings['currency'] })}
        >
          <option value="RUB">Российский рубль · ₽</option>
          <option value="USD">Доллар · $</option>
          <option value="EUR">Евро · €</option>
        </AppSelect>
      </Field>
      <Field label="Формат даты">
        <AppSelect
          value={s.dateFormat}
          onChange={(e) => onChange({ ...s, dateFormat: e.target.value as Settings['dateFormat'] })}
        >
          <option value="long">1 декабря 2026</option>
          <option value="short">01.12.2026</option>
        </AppSelect>
      </Field>
    </div>
  )
}
export function WorkTimeFields({
  settings: s,
  onChange,
}: {
  settings: Settings
  onChange: (s: Settings) => void
}) {
  return (
    <div className="form-grid">
      <div className="two">
        <Field label="Начало">
          <PickerInput
            type="time"
            value={s.defaultShiftStart}
            onChange={(e) => onChange({ ...s, defaultShiftStart: e.target.value })}
            required
          />
        </Field>
        <Field label="Окончание">
          <PickerInput
            type="time"
            value={s.defaultShiftEnd}
            onChange={(e) => onChange({ ...s, defaultShiftEnd: e.target.value })}
            required
          />
        </Field>
      </div>
      <Field label="Перерыв, минут">
        <input
          type="number"
          min="0"
          max="1439"
          value={s.defaultBreakMinutes}
          onChange={(e) => onChange({ ...s, defaultBreakMinutes: Number(e.target.value) })}
          required
        />
      </Field>
    </div>
  )
}
export function MoneyField({
  label,
  value,
  onChange,
  max = 10000000000,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  max?: number
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        max={max}
        step="0.01"
        defaultValue={decimal(value)}
        key={label}
        required
        onBlur={(e) => {
          try {
            const n = decimalUnits(e.target.value)
            onChange(n)
          } catch {
            e.target.setCustomValidity('Введите неотрицательное число с точностью до сотых.')
            e.target.reportValidity()
          }
        }}
        onInput={(e) => e.currentTarget.setCustomValidity('')}
        onChange={(e) => {
          try {
            onChange(decimalUnits(e.target.value))
          } catch {
            /* Incomplete input is validated by the form. */
          }
        }}
      />
    </Field>
  )
}
export function EarningsFields({
  settings: s,
  onChange,
}: {
  settings: Settings
  onChange: (s: Settings) => void
}) {
  return (
    <div className="form-grid">
      <MoneyField
        label="Часовая ставка"
        value={s.defaultHourlyRate}
        onChange={(n) => onChange({ ...s, defaultHourlyRate: n })}
      />
      <MoneyField
        label="Процент от чеков"
        value={s.defaultCommissionPercent}
        max={100}
        onChange={(n) => onChange({ ...s, defaultCommissionPercent: n })}
      />
      <Field label="Как получаете чаевые?">
        <AppSelect
          value={s.tipsPaymentMode}
          onChange={(e) =>
            onChange({ ...s, tipsPaymentMode: e.target.value as Settings['tipsPaymentMode'] })
          }
        >
          <option value="direct">Сразу после смены</option>
          <option value="employer">Вместе с выплатой работодателя</option>
        </AppSelect>
      </Field>
    </div>
  )
}
export function ThemeFields({
  settings: s,
  onChange,
}: {
  settings: Settings
  onChange: (s: Settings) => void
}) {
  return (
    <div className="form-grid">
      <Field label="Тема">
        <AppSelect
          value={s.themeMode}
          onChange={(e) => onChange({ ...s, themeMode: e.target.value as Settings['themeMode'] })}
        >
          <option value="light">Светлая</option>
          <option value="dark">Тёмная</option>
          <option value="system">Как в системе</option>
        </AppSelect>
      </Field>
      <span>Цветовой акцент</span>
      <div className="segmented">
        {(['lavender', 'green', 'peach'] as const).map((a, i) => (
          <button
            type="button"
            key={a}
            className={`swatch ${s.accentColor === a ? 'active' : ''}`}
            style={{ '--swatch': ['#C9BCE5', '#A8C5B3', '#F3D3B8'][i] } as React.CSSProperties}
            aria-pressed={s.accentColor === a}
            onClick={() => onChange({ ...s, accentColor: a })}
          >
            {['Лаванда', 'Зелень', 'Персик'][i]}
          </button>
        ))}
      </div>
      <div className={`theme-preview ${s.themeMode === 'dark' ? 'dark-preview' : ''}`}>
        <span
          style={{
            background: { lavender: '#C9BCE5', green: '#A8C5B3', peach: '#F3D3B8' }[s.accentColor],
          }}
        >
          <BrandMark />
        </span>
        <div>
          <strong>Ваш ритм. Ваш Shiftly.</strong>
          <p>Так будет выглядеть приложение</p>
        </div>
      </div>
    </div>
  )
}
export function PayrollFields({
  rule,
  onChange,
}: {
  rule: PayrollRule
  onChange: (r: PayrollRule) => void
}) {
  const change = (kind: 'advance' | 'salary', definition: PeriodDefinition) =>
    onChange({ ...rule, [kind]: definition })
  return (
    <div className="form-grid">
      {(['advance', 'salary'] as const).map((kind) => (
        <fieldset key={kind}>
          <legend>{kind === 'advance' ? 'Аванс' : 'Зарплата'}</legend>
          <Field label="День выплаты">
            <input
              type="number"
              min="1"
              max="31"
              required
              value={rule[kind].paymentDay}
              onChange={(e) => change(kind, { ...rule[kind], paymentDay: Number(e.target.value) })}
            />
          </Field>
          {(['start', 'end'] as const).map((boundary) => (
            <div className="two" key={boundary}>
              <Field label={boundary === 'start' ? 'Начало периода' : 'Конец включительно'}>
                <input
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={rule[kind][boundary].day}
                  onChange={(e) =>
                    change(kind, {
                      ...rule[kind],
                      [boundary]: { ...rule[kind][boundary], day: Number(e.target.value) },
                    })
                  }
                />
              </Field>
              <Field label="Месяц относительно выплаты">
                <AppSelect
                  value={rule[kind][boundary].monthOffset}
                  onChange={(e) =>
                    change(kind, {
                      ...rule[kind],
                      [boundary]: { ...rule[kind][boundary], monthOffset: Number(e.target.value) },
                    })
                  }
                >
                  <option value="0">Текущий</option>
                  <option value="-1">Предыдущий</option>
                  <option value="-2">Два месяца назад</option>
                </AppSelect>
              </Field>
            </div>
          ))}
        </fieldset>
      ))}
      <p className="muted">
        Если числа нет в месяце, используется его последний день. Окончание включительно;
        пересечения периодов запрещены.
      </p>
    </div>
  )
}
