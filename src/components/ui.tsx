import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react'
import { X, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import {
  dateLabel,
  dayAdd,
  monthAdd,
  monthStart,
  today,
  weekStart,
  dateRange,
  monthGridDates,
} from '../domain/dates'
import { scheduleDay, dayTypes } from '../domain/schedule'
import { useAppData } from '../app/context'
import type { Cycle, Override } from '../domain/model'

export function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  const fieldId = useId()
  const controlId = isValidElement(children)
    ? (children.props as { id?: string }).id || fieldId
    : fieldId
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ id?: string; 'aria-labelledby'?: string }>, {
        id: controlId,
        'aria-labelledby': `${fieldId}-label`,
      })
    : children
  return (
    <div className="field">
      <label id={`${fieldId}-label`} htmlFor={controlId}>
        {label}
      </label>
      {control}
      {hint && <small>{hint}</small>}
    </div>
  )
}
export function Stat({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string
  value: ReactNode
  sub?: string
  accent?: boolean
}) {
  return (
    <div className={`card stat ${accent ? 'tinted' : ''}`}>
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  )
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string
  text: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <CalendarDays size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  )
}
export function Sheet({
  title,
  children,
  onClose,
  dirty = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  dirty?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => {
    const el = ref.current!,
      previous = document.activeElement as HTMLElement | null
    el.showModal()
    const cancel = (e: Event) => {
      e.preventDefault()
      closeRef.current()
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    el.addEventListener('cancel', cancel)
    window.addEventListener('beforeunload', unload)
    document.body.style.overflow = 'hidden'
    return () => {
      el.removeEventListener('cancel', cancel)
      window.removeEventListener('beforeunload', unload)
      el.close()
      document.body.style.overflow = ''
      previous?.focus()
    }
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-labelledby="sheet-title">
      <div className="sheet-handle" />
      <header className="sheet-header">
        <h2 id="sheet-title">{title}</h2>
        <button className="icon-button" type="button" aria-label="Закрыть" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="sheet-content">{children}</div>
    </dialog>
  )
}
export function CalendarGrid({
  selected,
  onSelect,
  month,
  onMonth,
  compact = false,
  cycles,
  overrides,
}: {
  selected: string
  onSelect: (d: string) => void
  month: string
  onMonth: (m: string) => void
  compact?: boolean
  cycles?: Cycle[]
  overrides?: Override[]
}) {
  const data = useAppData()
  const first = compact ? weekStart(selected) : weekStart(monthStart(month))
  const dates = compact ? dateRange(first, dayAdd(first, 7)) : monthGridDates(month)
  return (
    <div className="calendar">
      <div className="calendar-heading">
        <h3>{dateLabel(month, 'LLLL yyyy')}</h3>
        <div className="row">
          <button
            className="icon-button"
            aria-label={compact ? 'Предыдущая неделя' : 'Предыдущий месяц'}
            onClick={() =>
              compact ? onSelect(dayAdd(selected, -7)) : onMonth(monthAdd(month, -1))
            }
          >
            <ChevronLeft size={20} />
          </button>
          <button
            className="icon-button"
            aria-label={compact ? 'Следующая неделя' : 'Следующий месяц'}
            onClick={() => (compact ? onSelect(dayAdd(selected, 7)) : onMonth(monthAdd(month, 1)))}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <div className="calendar-grid weekdays">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="calendar-grid">
        {dates.map((d) => {
          const state = scheduleDay(
            d,
            cycles || data.cycles,
            overrides || data.overrides,
            data.shifts,
          )
          const complete = state.shift?.completionStatus === 'completed'
          const missing = state.isWork && !complete && d < today()
          return (
            <button
              key={d}
              type="button"
              className={`calendar-day ${state.type} ${d === selected ? 'selected' : ''} ${d === today() ? 'today' : ''} ${!compact && d.slice(0, 7) !== month.slice(0, 7) ? 'outside' : ''}`}
              aria-pressed={d === selected}
              aria-label={`${dateLabel(d)} · ${dayTypes[state.type]}${complete ? ' · заполнена' : missing ? ' · не заполнена' : ''}`}
              onClick={() => onSelect(d)}
            >
              <span>{Number(d.slice(8))}</span>
              <small aria-hidden="true">
                {complete
                  ? '✓'
                  : state.type === 'extra'
                    ? '+'
                    : state.type === 'moved'
                      ? '↗'
                      : state.type === 'cancelled'
                        ? '×'
                        : missing
                          ? '!'
                          : state.isWork
                            ? '•'
                            : ''}
              </small>
            </button>
          )
        })}
      </div>
    </div>
  )
}
export const PeriodLabel = ({ start, end }: { start: string; end: string }) => (
  <>
    {dateLabel(start, 'd MMM')} – {dateLabel(dayAdd(end, -1), 'd MMM yyyy')}
  </>
)
