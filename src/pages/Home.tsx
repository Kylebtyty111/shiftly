import { internalReminders } from '../services/reminders'
import { useState } from 'react'
import {
  CalendarDays,
  ChevronDown,
  Plus,
  Wallet,
  Sparkles,
  Clock3,
  ShieldCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useAppData } from '../app/context'
import { CalendarGrid, Stat, PeriodLabel } from '../components/ui'
import { DayDetails } from '../features/DayDetails'
import { today, monthStart, monthAdd, dateLabel, dayDiff, dayAdd, dateRange } from '../domain/dates'
import { summarize, money } from '../domain/money'
import { scheduleDay, nextDay } from '../domain/schedule'
import { settlementBalance } from '../domain/payroll'
import type { ModalKind } from '../app/App'
export function Home({ open }: { open: (m: ModalKind) => void }) {
  const data = useAppData(),
    [selected, setSelected] = useState(today()),
    [month, setMonth] = useState(today()),
    [expanded, setExpanded] = useState(false)
  const now = today(),
    reduce = useReducedMotion(),
    completed = data.shifts.filter((s) => s.completionStatus === 'completed' && s.date <= now)
  const summary = summarize(
    completed.filter((s) => s.date >= monthStart(now) && s.date < monthAdd(monthStart(now), 1)),
  )
  const total = summarize(completed),
    paid = data.payments.reduce((n, p) => n + p.amount, 0),
    balance = total.employer - paid
  const nextWork = nextDay(now, true, data.cycles, data.overrides, data.shifts),
    nextRest = nextDay(now, false, data.cycles, data.overrides, data.shifts)
  const nextWorkStart = nextWork
    ? data.overrides.find((o) => o.date === nextWork)?.plannedStart ||
      data.settings.defaultShiftStart
    : data.settings.defaultShiftStart
  const nextPayment = data.periods
    .filter((p) => p.expectedPaymentDate >= now)
    .sort((a, b) => a.expectedPaymentDate.localeCompare(b.expectedPaymentDate))[0]
  const missing = dateRange(
    [dayAdd(now, -30), data.settings.createdAt.slice(0, 10)].sort().at(-1)!,
    now,
  ).filter((d) => {
    const s = scheduleDay(d, data.cycles, data.overrides, data.shifts)
    return s.isWork && s.shift?.completionStatus !== 'completed'
  })
  const reminder = (id: string) =>
    data.reminders.find(
      (r) => r.id === id && r.enabled && new Date().toTimeString().slice(0, 5) >= r.reminderTime,
    )?.enabled
  const alerts = internalReminders(data)
  const showBackup =
    reminder('backup') &&
    (!data.metadata?.lastBackupAt ||
      Date.now() - Date.parse(data.metadata.lastBackupAt) > 7 * 86400000)
  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">{dateLabel(now, 'EEEE, d MMMM')}</p>
          <h1>
            {data.settings.userName ? `Привет, ${data.settings.userName}` : 'Хорошего дня'}
            <span className="greeting-dot">.</span>
          </h1>
          <p className="muted">У каждого дня свой ритм</p>
        </div>
      </header>
      <div className="hero-income">
        <div className="row spread">
          <span>Ваш заработок · {dateLabel(now, 'LLLL')}</span>
          <Sparkles size={21} />
        </div>
        <strong>{money(summary.total, data.settings.currency)}</strong>
        <div className="row spread">
          <span>
            <Clock3 size={15} />
            {Math.round((summary.minutes / 60) * 100) / 100} ч · {summary.count} смен
          </span>
          <Link to="/earnings">Подробнее</Link>
        </div>
        <div className="hero-decoration" />
      </div>
      <div className="two stats">
        <Stat
          label={balance < 0 ? 'Переплата работодателя' : 'Осталось получить'}
          value={money(Math.abs(balance), data.settings.currency)}
          sub="За всё время"
        />
        <Stat
          label="Чаевые за месяц"
          value={money(summary.tips, data.settings.currency)}
          sub={
            summary.direct
              ? `Получено напрямую: ${money(summary.direct, data.settings.currency)}`
              : 'Включены в общий заработок'
          }
        />
      </div>
      <section className="card calendar-card">
        <Link className="calendar-open-link" to="/calendar">
          Открыть календарь <CalendarDays size={17} />
        </Link>
        <motion.div layout={!reduce}>
          <CalendarGrid
            selected={selected}
            onSelect={(d) => {
              setSelected(d)
              setMonth(d)
            }}
            month={month}
            onMonth={setMonth}
            compact={!expanded}
          />
          <button
            className="calendar-expand"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Свернуть до недели' : 'Показать весь месяц'}
            <ChevronDown className={expanded ? 'rotated' : ''} size={17} />
          </button>
        </motion.div>
      </section>
      <DayDetails date={selected} open={open} />
      {alerts.map((a) => (
        <div className="card reminder" key={a.id}>
          <h3>Напоминание</h3>
          <p>{a.message}</p>
          {a.date && (
            <button
              className="text-button"
              onClick={() => {
                setSelected(a.date!)
                setMonth(a.date!)
              }}
            >
              Открыть смену
            </button>
          )}
        </div>
      ))}
      <div className="upcoming row">
        <div>
          <span className="muted">Ближайшая смена</span>
          <strong>{nextWork ? dateLabel(nextWork, 'd MMM, EEE') : 'Не назначена'}</strong>
        </div>
        <div>
          <span className="muted">Ближайший выходной</span>
          <strong>{nextRest ? dateLabel(nextRest, 'd MMM, EEE') : 'Не найден'}</strong>
        </div>
      </div>
      {reminder('shift') && nextWork && (
        <p className="inline-hint">
          Ближайшая смена {dateLabel(nextWork, 'd MMMM')} в {nextWorkStart}. Напоминания работают
          при открытом приложении.
        </p>
      )}
      {nextPayment && reminder('payment') && (
        <section className="card payout-preview">
          <div className="row spread">
            <span className="day-icon">
              <Wallet size={22} />
            </span>
            <span className="pill">Через {dayDiff(nextPayment.expectedPaymentDate, now)} дн.</span>
          </div>
          <h3>
            {nextPayment.type === 'advance' ? 'Ближайший аванс' : 'Ближайшая зарплата'} ·{' '}
            {dateLabel(nextPayment.expectedPaymentDate, 'd MMMM')}
          </h3>
          <p className="muted">
            <PeriodLabel start={nextPayment.startDate} end={nextPayment.endDateExclusive} />
          </p>
          <strong>
            {money(
              settlementBalance(nextPayment, completed, data.allocations, data.periods).balance,
              data.settings.currency,
            )}
          </strong>
          <small>Осталось получить по заполненным сменам на сегодня</small>
        </section>
      )}
      <div className="section-title">
        <h2>Под рукой</h2>
      </div>
      <div className="two quick-actions">
        <button className="card" onClick={() => open({ kind: 'extra', date: now })}>
          <Plus />
          <span>Добавить подработку</span>
        </button>
        <button className="card" onClick={() => open({ kind: 'payment' })}>
          <Wallet />
          <span>Добавить выплату</span>
        </button>
      </div>
      {reminder('fill') && missing.length > 0 && (
        <section className="card reminder">
          <h3>Есть незаполненные смены</h3>
          <p>{missing.length} за последние 30 дней. Заполните их, чтобы видеть точный заработок.</p>
          <button
            className="text-button"
            onClick={() => {
              setSelected(missing[missing.length - 1])
              setMonth(missing[missing.length - 1])
              window.scrollTo({ top: 350, behavior: reduce ? 'instant' : 'smooth' })
            }}
          >
            Открыть ближайшую
          </button>
        </section>
      )}
      {showBackup && (
        <Link to="/settings" className="card backup-reminder">
          <ShieldCheck size={21} />
          <span>
            <b>Сохраните резервную копию</b>
            <small>Данные живут только на этом устройстве</small>
          </span>
        </Link>
      )}
      <footer className="quiet-footer">Меньше рутины. Больше жизни.</footer>
    </>
  )
}
