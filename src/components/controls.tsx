import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SelectHTMLAttributes,
  type InputHTMLAttributes,
  type ChangeEvent,
} from 'react'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'
import {
  dateLabel,
  dateRange,
  dayAdd,
  monthAdd,
  monthStart,
  today,
  weekStart,
} from '../domain/dates'

const plain = (node: ReactNode): string =>
  Children.toArray(node)
    .map((n) => (isValidElement<{ children?: ReactNode }>(n) ? plain(n.props.children) : String(n)))
    .join('')
function useDisclosure() {
  const [open, setOpen] = useState(false),
    ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  return { open, setOpen, ref }
}
export function AppSelect({
  children,
  value,
  onChange,
  required,
  disabled,
  id,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const { open, setOpen, ref } = useDisclosure(),
    generated = useId(),
    trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open)
      ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const options = Children.toArray(children)
    .filter(isValidElement)
    .map((n) => {
      const p = (
        n as React.ReactElement<{
          value?: string | number
          children?: ReactNode
          disabled?: boolean
        }>
      ).props
      return {
        value: String(p.value ?? plain(p.children)),
        label: plain(p.children),
        disabled: p.disabled,
      }
    })
  const selected = options.find((o) => o.value === String(value ?? ''))
  const choose = (v: string) => {
    onChange?.({
      target: { value: v },
      currentTarget: { value: v },
    } as ChangeEvent<HTMLSelectElement>)
    setOpen(false)
    trigger.current?.focus()
  }
  return (
    <div
      className="app-control"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault()
          e.stopPropagation()
          setOpen(false)
          trigger.current?.focus()
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (!open) setOpen(true)
          else {
            const buttons = [
              ...ref.current!.querySelectorAll<HTMLButtonElement>('[role=option]:not(:disabled)'),
            ]
            buttons[
              (buttons.indexOf(document.activeElement as HTMLButtonElement) + 1) % buttons.length
            ]?.focus()
          }
        }
      }}
    >
      <button
        ref={trigger}
        id={id}
        type="button"
        className="control-trigger"
        aria-label={props['aria-label']}
        aria-labelledby={props['aria-labelledby']}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={generated}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <span>{selected?.label || 'Выберите'}</span>
        <ChevronDown size={18} className={open ? 'rotated' : ''} />
      </button>
      <input
        className="control-validity"
        tabIndex={-1}
        aria-hidden="true"
        value={String(value ?? '')}
        required={required}
        disabled={disabled}
        onChange={() => {}}
        onInvalid={(e) => {
          e.preventDefault()
          trigger.current?.focus()
          setOpen(true)
        }}
      />
      {open && (
        <div className="control-panel" role="listbox" id={generated} aria-label="Варианты">
          {options.map((o, i) => (
            <button
              type="button"
              role="option"
              aria-selected={selected?.value === o.value}
              disabled={o.disabled}
              key={`${o.value}-${i}`}
              onClick={() => choose(o.value)}
            >
              <span>{o.label}</span>
              {selected?.value === o.value && <Check size={17} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function PickerInput({
  type,
  value,
  onChange,
  min,
  max,
  required,
  disabled,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  const { open, setOpen, ref } = useDisclosure(),
    trigger = useRef<HTMLButtonElement>(null)
  const v = String(value || ''),
    [view, setView] = useState(
      monthStart(type === 'month' && v ? `${v}-01` : type === 'date' && v ? v : today()),
    ),
    [draft, setDraft] = useState(v || '10:00')
  const valid = (s: string) => (!min || s >= String(min)) && (!max || s <= String(max))
  const commit = (s: string) => {
    if (!valid(s)) return
    onChange?.({
      target: { value: s },
      currentTarget: { value: s },
    } as ChangeEvent<HTMLInputElement>)
    setOpen(false)
    trigger.current?.focus()
  }
  const label = v
    ? type === 'time'
      ? v
      : dateLabel(type === 'month' ? `${v}-01` : v, type === 'month' ? 'LLLL yyyy' : 'd MMMM yyyy')
    : 'Выберите'
  return (
    <div
      className="app-control"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          e.preventDefault()
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <button
        ref={trigger}
        id={props.id}
        aria-label={props['aria-label']}
        aria-labelledby={props['aria-labelledby']}
        type="button"
        className="control-trigger"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setDraft(v || '10:00')
          if (v && type !== 'time') setView(monthStart(type === 'month' ? `${v}-01` : v))
          setOpen(!open)
        }}
      >
        <span>{label}</span>
        {type === 'time' ? <Clock3 size={18} /> : <CalendarDays size={18} />}
      </button>
      <input
        className="control-validity"
        aria-hidden="true"
        tabIndex={-1}
        value={v}
        required={required}
        disabled={disabled}
        onChange={() => {}}
        onInvalid={(e) => {
          e.preventDefault()
          trigger.current?.focus()
          setOpen(true)
        }}
      />
      {open && (
        <div
          className="picker-panel"
          role="dialog"
          aria-label={type === 'time' ? 'Выбор времени' : 'Выбор даты'}
        >
          {type === 'time' ? (
            <>
              <div className="time-columns">
                <AppSelect
                  aria-label="Часы"
                  value={draft.slice(0, 2)}
                  onChange={(e) => setDraft(`${e.target.value}:${draft.slice(3)}`)}
                >
                  {Array.from({ length: 24 }, (_, i) => (
                    <option key={i} value={String(i).padStart(2, '0')}>
                      {String(i).padStart(2, '0')}
                    </option>
                  ))}
                </AppSelect>
                <span>:</span>
                <AppSelect
                  aria-label="Минуты"
                  value={draft.slice(3)}
                  onChange={(e) => setDraft(`${draft.slice(0, 2)}:${e.target.value}`)}
                >
                  {Array.from({ length: 60 }, (_, i) => (
                    <option key={i} value={String(i).padStart(2, '0')}>
                      {String(i).padStart(2, '0')}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <button type="button" className="primary full" onClick={() => commit(draft)}>
                Готово
              </button>
            </>
          ) : (
            <>
              <div className="picker-heading">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Предыдущий месяц"
                  onClick={() => setView(monthAdd(view, -1))}
                >
                  <ChevronLeft size={18} />
                </button>
                <strong>{dateLabel(view, 'LLLL yyyy')}</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Следующий месяц"
                  onClick={() => setView(monthAdd(view, 1))}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="two picker-selects">
                <AppSelect
                  aria-label="Месяц"
                  value={view.slice(5, 7)}
                  onChange={(e) => setView(`${view.slice(0, 4)}-${e.target.value}-01`)}
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={String(i + 1).padStart(2, '0')}>
                      {dateLabel(`2026-${String(i + 1).padStart(2, '0')}-01`, 'LLLL')}
                    </option>
                  ))}
                </AppSelect>
                <AppSelect
                  aria-label="Год"
                  value={view.slice(0, 4)}
                  onChange={(e) => setView(`${e.target.value}-${view.slice(5, 7)}-01`)}
                >
                  {Array.from({ length: 301 }, (_, i) => (
                    <option key={i} value={1900 + i}>
                      {1900 + i}
                    </option>
                  ))}
                </AppSelect>
              </div>
              {type === 'month' ? (
                <button
                  type="button"
                  className="primary full"
                  disabled={!valid(view.slice(0, 7))}
                  onClick={() => commit(view.slice(0, 7))}
                >
                  Выбрать месяц
                </button>
              ) : (
                <>
                  <div className="calendar-grid weekdays">
                    {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>
                  <div className="calendar-grid">
                    {dateRange(weekStart(view), dayAdd(weekStart(view), 42)).map((d) => (
                      <button
                        type="button"
                        key={d}
                        disabled={!valid(d)}
                        aria-label={dateLabel(d)}
                        aria-pressed={d === v}
                        className={`picker-day ${d === v ? 'chosen' : ''} ${d.slice(0, 7) !== view.slice(0, 7) ? 'outside' : ''} ${d === today() ? 'is-today' : ''}`}
                        onClick={() => commit(d)}
                      >
                        {Number(d.slice(8))}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="text-button full"
                    disabled={!valid(today())}
                    onClick={() => commit(today())}
                  >
                    Сегодня
                  </button>
                </>
              )}
            </>
          )}
          {!required && v && (
            <button
              type="button"
              className="text-button full"
              onClick={() => {
                onChange?.({
                  target: { value: '' },
                  currentTarget: { value: '' },
                } as ChangeEvent<HTMLInputElement>)
                setOpen(false)
              }}
            >
              Сбросить выбор
            </button>
          )}
        </div>
      )}
    </div>
  )
}
