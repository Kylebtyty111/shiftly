import { useState } from 'react'
import { useAppData, useFeedback } from '../app/context'
import { Field } from '../components/ui'
import { PickerInput } from '../components/controls'
import { dateLabel } from '../domain/dates'
import { savePlannedTime } from '../services/repository'
export function PlannedTimeForm({ date, done }: { date: string; done: () => void }) {
  const data = useAppData(),
    { run, busy } = useFeedback()
  const override = data.overrides.find((o) => o.date === date)
  const [start, setStart] = useState(override?.plannedStart || data.settings.defaultShiftStart)
  const [end, setEnd] = useState(override?.plannedEnd || data.settings.defaultShiftEnd)
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await run(() => savePlannedTime(date, start, end), 'Время подработки сохранено')) done()
      }}
    >
      <p className="section-note">
        {dateLabel(date)}. Это план смены: заработок появится после её заполнения.
      </p>
      <div className="two">
        <Field label="Начало подработки">
          <PickerInput
            type="time"
            value={start}
            required
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="Окончание подработки">
          <PickerInput type="time" value={end} required onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      {end <= start && <p className="muted">Смена закончится на следующий день.</p>}
      <button className="primary" disabled={busy}>
        Сохранить время
      </button>
    </form>
  )
}
