import { PickerInput } from '../components/controls'
import { useState } from 'react'
import { CalendarGrid, Field } from '../components/ui'
import { useAppData } from '../app/context'
import { today, monthStart, monthAdd, dateRange } from '../domain/dates'
import { scheduleDay } from '../domain/schedule'
import { DayDetails } from '../features/DayDetails'
import type { ModalKind } from '../app/App'
export function CalendarPage({ open }: { open: (m: ModalKind) => void }) {
  const data = useAppData(),
    [month, setMonth] = useState(monthStart(today())),
    [selected, setSelected] = useState(today())
  const days = dateRange(monthStart(month), monthAdd(monthStart(month), 1)).map((d) =>
    scheduleDay(d, data.cycles, data.overrides, data.shifts),
  )
  return (
    <>
      <header className="page-header">
        <p className="eyebrow">ПЛАНЫ И СВОБОДНОЕ ВРЕМЯ</p>
        <h1>Ваш календарь</h1>
        <p className="muted">Весь рабочий ритм перед глазами</p>
      </header>
      <div className="row spread month-controls">
        <Field label="Месяц и год">
          <PickerInput
            type="month"
            value={month.slice(0, 7)}
            min="1900-01"
            max="2200-12"
            onChange={(e) => {
              if (e.target.value) setMonth(`${e.target.value}-01`)
            }}
          />
        </Field>
        <button
          className="secondary"
          onClick={() => {
            setMonth(monthStart(today()))
            setSelected(today())
          }}
        >
          Сегодня
        </button>
      </div>
      <section className="card calendar-card">
        <CalendarGrid
          month={month}
          onMonth={setMonth}
          selected={selected}
          onSelect={(d) => {
            setSelected(d)
            setMonth(monthStart(d))
          }}
        />
        <div className="legend">
          <span>• По графику</span>
          <span>+ Подработка</span>
          <span>↗ Перенос</span>
          <span>× Отмена</span>
          <span>✓ Заполнена</span>
          <span>! Не заполнена</span>
        </div>
      </section>
      <div className="calendar-summary">
        <b>{days.filter((d) => d.isWork).length} по плану</b>
        <span>
          {days.filter((d) => d.shift?.completionStatus === 'completed').length} отработано ·{' '}
          {days.filter((d) => d.type === 'extra').length} дополнительных
        </span>
      </div>
      <DayDetails key={selected} date={selected} open={open} />
    </>
  )
}
