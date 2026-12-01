import { confirmAction } from '../components/Confirmation'
import { AppSelect, PickerInput } from '../components/controls'
import { useState } from 'react'
import { useAppData, useFeedback } from '../app/context'
import { Field, CalendarGrid } from '../components/ui'
import { uid, timestamps, type Cycle } from '../domain/model'
import { today } from '../domain/dates'
import { startCycle } from '../services/repository'
import { dayTypes } from '../domain/schedule'
export function CycleForm({ date, done }: { date: string; done: () => void }) {
  const data = useAppData(),
    { run, busy } = useFeedback()
  const [c, setC] = useState<Cycle>({
    id: uid(),
    effectiveFrom: date < today() ? today() : date,
    anchorDate: date < today() ? today() : date,
    workDays: 2,
    restDays: 2,
    anchorPhase: 0,
    ...timestamps(),
  })
  const [month, setMonth] = useState(c.effectiveFrom),
    [selected, setSelected] = useState(c.effectiveFrom),
    [remove, setRemove] = useState<string[]>([])
  const future = data.overrides.filter((o) => o.date >= c.effectiveFrom)
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          !(await confirmAction('Начать новый график? Прошедшие смены и их заработок сохранятся.'))
        )
          return
        if (await run(() => startCycle(c, remove), 'Новый цикл сохранён')) done()
      }}
    >
      <p className="muted">
        История сохраняется. Заполненные смены остаются на своих датах. Ручные изменения
        сохраняются, если вы явно не отметите их для удаления.
      </p>
      <Field label="Начало нового цикла">
        <PickerInput
          type="date"
          min={today()}
          max="2200-12-31"
          required
          value={c.effectiveFrom}
          onChange={(e) => {
            setC({ ...c, effectiveFrom: e.target.value, anchorDate: e.target.value })
            setMonth(e.target.value)
          }}
        />
      </Field>
      <div className="two">
        <Field label="Рабочих дней">
          <input
            type="number"
            min="1"
            max="31"
            value={c.workDays}
            required
            onChange={(e) => setC({ ...c, workDays: Number(e.target.value), anchorPhase: 0 })}
          />
        </Field>
        <Field label="Выходных">
          <input
            type="number"
            min="1"
            max="31"
            value={c.restDays}
            required
            onChange={(e) => setC({ ...c, restDays: Number(e.target.value), anchorPhase: 0 })}
          />
        </Field>
      </div>
      <Field label="Позиция первого дня">
        <AppSelect
          value={c.anchorPhase}
          onChange={(e) => setC({ ...c, anchorPhase: Number(e.target.value) })}
        >
          {Array.from({ length: Math.max(0, Math.min(62, c.workDays + c.restDays)) }, (_, i) => (
            <option key={i} value={i}>
              {i < c.workDays ? `Рабочий ${i + 1}` : `Выходной ${i - c.workDays + 1}`}
            </option>
          ))}
        </AppSelect>
      </Field>
      <h3>Предварительный календарь</h3>
      <CalendarGrid
        month={month}
        onMonth={setMonth}
        selected={selected}
        onSelect={setSelected}
        cycles={[...data.cycles.filter((old) => old.effectiveFrom !== c.effectiveFrom), c]}
        overrides={data.overrides.filter((o) => !remove.includes(o.id))}
      />
      {future.length > 0 && (
        <fieldset>
          <legend>Будущие ручные изменения</legend>
          {future.map((o) => (
            <label className="check-row" key={o.id}>
              <input
                type="checkbox"
                checked={remove.includes(o.id)}
                disabled={!!o.relatedOverrideId || data.shifts.some((s) => s.date === o.date)}
                onChange={(e) =>
                  setRemove(
                    e.target.checked ? [...remove, o.id] : remove.filter((id) => id !== o.id),
                  )
                }
              />
              Удалить исключение {o.date} · {dayTypes[o.overrideType]}
              {o.relatedOverrideId ? ' · связанный перенос сохраняется' : ''}
            </label>
          ))}
        </fieldset>
      )}
      <button className="primary" disabled={busy}>
        Подтвердить новый цикл
      </button>
    </form>
  )
}
