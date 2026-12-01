import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { useAppData, useFeedback } from '../app/context'
import { Field, PeriodLabel } from '../components/ui'
import { AppSelect, PickerInput } from '../components/controls'
import { MoneyField } from '../components/settingsFields'
import { today, dateLabel, dayAdd } from '../domain/dates'
import { uid, timestamps, type Payment } from '../domain/model'
import { money } from '../domain/money'
import { settlementBalance, suggestedPeriod } from '../domain/payroll'
import { savePayment } from '../services/repository'
export function PaymentForm({ payment: old, done }: { payment?: Payment; done: () => void }) {
  const data = useAppData(),
    { run, busy } = useFeedback()
  const [p, setP] = useState<Payment>(
    () =>
      old || {
        id: uid(),
        paymentDate: today(),
        paymentType: 'advance',
        amount: 0,
        note: '',
        ...timestamps(),
      },
  )
  const original = old ? data.allocations.filter((a) => a.paymentId === old.id) : []
  const [advanced, setAdvanced] = useState(original.length > 1)
  const [periodId, setPeriodId] = useState(
    original[0]?.payrollPeriodId ||
      suggestedPeriod(p.paymentDate, p.paymentType, data.periods)?.id ||
      '',
  )
  const [manualPeriod, setManualPeriod] = useState(!!old)
  const [parts, setParts] = useState(
    original.length
      ? original
      : [{ id: uid(), paymentId: p.id, payrollPeriodId: periodId, allocatedAmount: 0 }],
  )
  const period = data.periods.find((x) => x.id === periodId)
  const changePayment = (update: Partial<Payment>) => {
    const next = { ...p, ...update }
    setP(next)
    if (!manualPeriod && !advanced)
      setPeriodId(suggestedPeriod(next.paymentDate, next.paymentType, data.periods)?.id || '')
  }
  const allocations = advanced
    ? parts
    : [
        {
          id: original[0]?.id || `${p.id}:allocation`,
          paymentId: p.id,
          payrollPeriodId: periodId,
          allocatedAmount: p.amount,
        },
      ]
  const total = allocations.reduce((sum, a) => sum + a.allocatedAmount, 0)
  const before = period
    ? settlementBalance(
        period,
        data.shifts.filter((s) => s.date <= today()),
        data.allocations.filter((a) => a.paymentId !== p.id),
        data.periods,
      )
    : undefined
  const label = (id: string) => {
    const x = data.periods.find((p) => p.id === id)
    return x
      ? `${x.type === 'advance' ? 'Аванс' : 'Зарплата'} · ${dateLabel(x.startDate, 'd MMM')} – ${dateLabel(dayAdd(x.endDateExclusive, -1), 'd MMM yyyy')}`
      : 'Выберите расчёт'
  }
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await run(() => savePayment(p, allocations), 'Выплата сохранена. Остаток пересчитан.'))
          done()
      }}
    >
      <p className="section-note">
        Записывайте только деньги, которые уже получили. Аванс уменьшит остаток к зарплате
        автоматически.
      </p>
      <Field label="Когда получили">
        <PickerInput
          type="date"
          min="1900-01-01"
          max={today()}
          value={p.paymentDate}
          onChange={(e) => changePayment({ paymentDate: e.target.value })}
          required
        />
      </Field>
      <Field label="Что получили">
        <AppSelect
          value={p.paymentType}
          onChange={(e) => changePayment({ paymentType: e.target.value as Payment['paymentType'] })}
        >
          <option value="advance">Аванс</option>
          <option value="salary">Зарплата</option>
          <option value="other">Другая выплата</option>
        </AppSelect>
      </Field>
      <MoneyField
        label="Сколько получили"
        value={p.amount}
        onChange={(amount) => changePayment({ amount })}
      />
      {!advanced && (
        <>
          <Field
            label="За какой расчёт"
            hint="Подобран по дате и типу выплаты. При необходимости выберите другой."
          >
            <AppSelect
              value={periodId}
              required
              onChange={(e) => {
                setManualPeriod(true)
                setPeriodId(e.target.value)
              }}
            >
              <option value="">Выберите расчёт</option>
              {[...data.periods]
                .sort((a, b) => b.startDate.localeCompare(a.startDate))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {label(x.id)}
                  </option>
                ))}
            </AppSelect>
          </Field>
          {before && (
            <div className="card tinted breakdown">
              <h3>{p.paymentType === 'advance' ? 'После аванса' : 'После этой выплаты'}</h3>
              <div>
                <span>
                  {period?.type === 'salary' ? 'Начислено за цикл' : 'Начислено за период'}
                </span>
                <b>{money(before.cycleAccrued, data.settings.currency)}</b>
              </div>
              {before.opening !== 0 && (
                <div>
                  <span>Остаток прошлых расчётов</span>
                  <b>{money(before.opening, data.settings.currency)}</b>
                </div>
              )}
              <div>
                <span>Уже получено</span>
                <b>{money(before.cyclePaid, data.settings.currency)}</b>
              </div>
              <div>
                <span>Получено сейчас</span>
                <b>{money(p.amount, data.settings.currency)}</b>
              </div>
              <div className="total">
                <span>
                  {before.balance - p.amount < 0
                    ? 'Получено сверх начисленного'
                    : 'Останется получить'}
                </span>
                <strong>
                  {money(Math.abs(before.balance - p.amount), data.settings.currency)}
                </strong>
              </div>
              <small>
                По заполненным сменам на сегодня. Новые смены увеличат начисление. Остаток после
                аванса учитывается при расчёте зарплаты.
              </small>
            </div>
          )}
        </>
      )}
      <details
        open={advanced}
        onToggle={(e) => {
          const isOpen = e.currentTarget.open
          if (isOpen !== advanced) {
            setAdvanced(isOpen)
            if (isOpen && !original.length)
              setParts([
                {
                  id: uid(),
                  paymentId: p.id,
                  payrollPeriodId: periodId,
                  allocatedAmount: p.amount,
                },
              ])
          }
        }}
      >
        <summary>Дополнительно: разделить выплату между периодами</summary>
        {advanced && (
          <div className="form-grid">
            {parts.map((a, i) => (
              <div className="allocation card" key={a.id}>
                <Field label="Расчёт">
                  <AppSelect
                    value={a.payrollPeriodId}
                    required
                    onChange={(e) =>
                      setParts(
                        parts.map((b, j) =>
                          j === i ? { ...b, payrollPeriodId: e.target.value } : b,
                        ),
                      )
                    }
                  >
                    <option value="">Выберите расчёт</option>
                    {data.periods.map((x) => (
                      <option key={x.id} value={x.id}>
                        {label(x.id)}
                      </option>
                    ))}
                  </AppSelect>
                </Field>
                <MoneyField
                  label={`Часть выплаты ${i + 1}`}
                  value={a.allocatedAmount}
                  onChange={(n) =>
                    setParts(parts.map((b, j) => (j === i ? { ...b, allocatedAmount: n } : b)))
                  }
                />
                {parts.length > 1 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setParts(parts.filter((_, j) => j !== i))}
                  >
                    <X size={16} />
                    Убрать
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setParts([
                  ...parts,
                  { id: uid(), paymentId: p.id, payrollPeriodId: '', allocatedAmount: 0 },
                ])
              }
            >
              <Plus size={17} />
              Добавить период
            </button>
            <p className={total === p.amount ? 'muted' : 'error'}>
              Распределено {money(total, data.settings.currency)} из{' '}
              {money(p.amount, data.settings.currency)}
            </p>
          </div>
        )}
      </details>
      {!data.periods.length && (
        <p className="inline-hint">
          Сначала настройте аванс и зарплату в разделе «Настройки → Аванс и зарплата».
        </p>
      )}
      <Field label="Комментарий">
        <textarea
          value={p.note}
          maxLength={2000}
          rows={2}
          onChange={(e) => setP({ ...p, note: e.target.value })}
        />
      </Field>
      <button
        className="primary"
        disabled={busy || !p.amount || total !== p.amount || (!advanced && !periodId)}
      >
        Сохранить выплату
      </button>
    </form>
  )
}
