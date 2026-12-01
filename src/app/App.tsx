import { confirmAction } from '../components/Confirmation'
import { BrandMark } from '../components/BrandMark'
import { PickerInput } from '../components/controls'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { HashRouter, NavLink, Route, Routes, Navigate } from 'react-router-dom'
import { House, CalendarDays, ChartNoAxesCombined, Settings2, RefreshCw } from 'lucide-react'
import { useAppData, useFeedback, AppProvider } from './context'
import { useUpdates } from './updates'
import { Onboarding, newRule } from '../pages/Onboarding'
import { Home } from '../pages/Home'
import { CalendarPage } from '../pages/Calendar'
const EarningsPage = lazy(() =>
  import('../pages/Earnings').then((m) => ({ default: m.EarningsPage })),
)
const SettingsPage = lazy(() =>
  import('../pages/Settings').then((m) => ({ default: m.SettingsPage })),
)
import { Sheet, Field, PeriodLabel } from '../components/ui'
import { ShiftForm } from '../features/ShiftForm'
import { PlannedTimeForm } from '../features/PlannedTimeForm'
import { CycleForm } from '../features/CycleForm'
import { PaymentForm } from '../features/PaymentForm'
import {
  ProfileFields,
  WorkTimeFields,
  EarningsFields,
  ThemeFields,
  PayrollFields,
} from '../components/settingsFields'
import { db } from '../database/db'
import { type Payment, type PayrollRule } from '../domain/model'
import { dayAdd, monthAdd, today } from '../domain/dates'
import { ensurePeriods, moveShift, saveRule, saveSettings, setDay } from '../services/repository'
import { previewRule, validateRule } from '../domain/payroll'
import { workedMinutes } from '../domain/money'

export type ModalKind =
  | { kind: 'shift'; date: string }
  | { kind: 'cycle'; date: string }
  | { kind: 'move'; date: string }
  | { kind: 'extra'; date: string }
  | { kind: 'plan'; date: string }
  | { kind: 'payment'; payment?: Payment }
  | { kind: 'settings'; section: string }
  | { kind: 'payroll' }
  | { kind: 'erase' }
function ModalContent({ modal, done }: { modal: ModalKind; done: () => void }) {
  if (modal.kind === 'shift') return <ShiftForm date={modal.date} done={done} />
  if (modal.kind === 'plan') return <PlannedTimeForm date={modal.date} done={done} />
  if (modal.kind === 'payment') return <PaymentForm payment={modal.payment} done={done} />
  if (modal.kind === 'cycle') return <CycleForm date={modal.date} done={done} />
  if (modal.kind === 'settings') return <SettingsForm section={modal.section} done={done} />
  if (modal.kind === 'payroll') return <PayrollForm done={done} />
  if (modal.kind === 'erase') return <EraseForm done={done} />
  return <DateAction modal={modal} done={done} />
}
function DateAction({
  modal,
  done,
}: {
  modal: Extract<ModalKind, { date: string }>
  done: () => void
}) {
  const [date, setDate] = useState(modal.kind === 'move' ? dayAdd(modal.date, 1) : modal.date),
    { run, busy } = useFeedback()
  const { settings } = useAppData()
  const [start, setStart] = useState(settings.defaultShiftStart)
  const [end, setEnd] = useState(settings.defaultShiftEnd)
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          modal.kind === 'move' &&
          !(await confirmAction(
            'Перенести смену вместе с заполненными данными? Основной цикл не изменится.',
          ))
        )
          return
        if (
          await run(
            () =>
              modal.kind === 'move'
                ? moveShift(modal.date, date)
                : setDay(date, 'extra', { start, end }),
            modal.kind === 'move' ? 'Смена перенесена' : 'Подработка добавлена',
          )
        )
          done()
      }}
    >
      <p className="muted">
        {modal.kind === 'move'
          ? 'Выберите свободный выходной. Записи и финансовые данные переместятся атомарно; основной цикл сохранится.'
          : 'Подработка не изменяет основной график. После добавления заполните её в календаре.'}
      </p>
      <Field label={modal.kind === 'move' ? 'Новая дата' : 'Дата подработки'}>
        <PickerInput
          type="date"
          min="1900-01-01"
          max="2200-12-31"
          value={date}
          required
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>
      {modal.kind === 'extra' && (
        <div className="two">
          <Field label="Начало подработки">
            <PickerInput
              type="time"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </Field>
          <Field label="Окончание подработки">
            <PickerInput
              type="time"
              required
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>
      )}
      <button className="primary" disabled={busy}>
        Подтвердить
      </button>
    </form>
  )
}
function SettingsForm({ section, done }: { section: string; done: () => void }) {
  const data = useAppData(),
    [s, setS] = useState(data.settings),
    { run, busy } = useFeedback()
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          await run(async () => {
            workedMinutes(s.defaultShiftStart, s.defaultShiftEnd, s.defaultBreakMinutes)
            if (
              s.currency !== data.settings.currency &&
              (data.shifts.length || data.payments.length)
            )
              throw new Error(
                'Валюта уже используется в записях. Смена валюты требует отдельной базы или предварительного экспорта и очистки данных; автоматической конвертации нет.',
              )
            await saveSettings(s)
          })
        )
          done()
      }}
    >
      {section === 'profile' && <ProfileFields settings={s} onChange={setS} />}
      {section === 'worktime' && <WorkTimeFields settings={s} onChange={setS} />}
      {section === 'rates' && (
        <>
          <EarningsFields settings={s} onChange={setS} />
          <p className="muted">Сохранённые смены сохранят свои ставки.</p>
        </>
      )}
      {section === 'theme' && <ThemeFields settings={s} onChange={setS} />}
      <button className="primary" disabled={busy}>
        Сохранить настройки
      </button>
    </form>
  )
}
function PayrollForm({ done }: { done: () => void }) {
  const data = useAppData(),
    { run, busy } = useFeedback()
  const lastEnd = data.periods
    .map((p) => p.endDateExclusive)
    .sort()
    .at(-1)
  const [rule, setRule] = useState<PayrollRule>(() => ({
    ...newRule(),
    effectiveFrom: data.rules.length
      ? data.periods
          .filter((p) => p.startDate > today())
          .map((p) => p.startDate)
          .sort()[0] ||
        lastEnd ||
        today()
      : '1900-01-01',
  }))
  let error = ''
  try {
    validateRule(rule)
  } catch (e) {
    error = (e as Error).message
  }
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (error) return
        if (
          await run(async () => {
            await saveRule(rule)
          }, 'Правила сохранены')
        )
          done()
      }}
    >
      <p className="muted">
        Новые правила сохраняются отдельно от истории. Дату начала выбирайте на границе периодов.
        Существующие закрытые периоды и выплаты остаются прежними.
      </p>
      {data.rules.length > 0 && (
        <Field label="Действует с">
          <PickerInput
            type="date"
            min={today()}
            max="2199-12-31"
            required
            value={rule.effectiveFrom}
            onChange={(e) => setRule({ ...rule, effectiveFrom: e.target.value })}
          />
        </Field>
      )}
      <PayrollFields rule={rule} onChange={setRule} />
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : (
        <details open>
          <summary>Предварительный просмотр · 3 месяца</summary>
          {previewRule(
            rule,
            rule.effectiveFrom === '1900-01-01' ? today() : rule.effectiveFrom,
            3,
          ).map((p) => (
            <p key={p.id}>
              {p.type === 'advance' ? 'Аванс' : 'Зарплата'} · {p.expectedPaymentDate}
              <br />
              <PeriodLabel start={p.startDate} end={p.endDateExclusive} />
            </p>
          ))}
        </details>
      )}
      <button className="primary" disabled={busy || !!error}>
        Сохранить правила
      </button>
    </form>
  )
}
function EraseForm({ done }: { done: () => void }) {
  const [text, setText] = useState(''),
    { run, busy } = useFeedback()
  return (
    <form
      className="form-grid"
      onSubmit={async (e) => {
        e.preventDefault()
        if (
          text !== 'УДАЛИТЬ' ||
          !(await confirmAction(
            'Все локальные смены, выплаты и настройки будут удалены. Продолжить?',
          ))
        )
          return
        if (
          await run(
            () =>
              db.transaction('rw', db.tables, async () => {
                for (const table of db.tables) await table.clear()
                await db.metadata.put({
                  id: 'metadata',
                  schemaVersion: 1,
                  appVersion: '1.0.0',
                  onboardingCompleted: false,
                  installHintDismissed: false,
                })
              }),
            'Данные удалены',
          )
        )
          done()
      }}
    >
      <p>
        Сначала сохраните резервную копию в настройках. Очистка удалит все записи только из этого
        браузера; экспортированные файлы останутся там, где вы их сохранили.
      </p>
      <Field label="Введите УДАЛИТЬ для подтверждения">
        <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      </Field>
      <button className="danger-button" disabled={busy || text !== 'УДАЛИТЬ'}>
        Удалить все данные
      </button>
    </form>
  )
}
function Shell() {
  const data = useAppData(),
    { notify } = useFeedback(),
    [modal, setModal] = useState<ModalKind>(),
    [dirty, setDirty] = useState(false),
    [dbChanged, setDbChanged] = useState(false)
  const updates = useUpdates(dirty)
  const [, refreshClock] = useState(0)
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        refreshClock((value) => value + 1)
        ensurePeriods().catch(() => notify('Проверьте настройки расчётных периодов.'))
      }
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  useEffect(() => {
    ensurePeriods().catch(() =>
      notify('Не удалось сформировать расчётные периоды. Проверьте их настройки.'),
    )
  }, [data.shifts.map((shift) => shift.date).join(','), data.rules.length])
  useEffect(() => {
    const handler = () => setDbChanged(true)
    window.addEventListener('shiftly-db-versionchange', handler)
    return () => window.removeEventListener('shiftly-db-versionchange', handler)
  }, [])
  const open = (m: ModalKind) => {
    setDirty(false)
    setModal(m)
  }
  const done = () => {
    setDirty(false)
    setModal(undefined)
  }
  const close = async () => {
    if (!dirty || (await confirmAction('Закрыть форму без сохранения изменений?'))) done()
  }
  if (dbChanged)
    return (
      <main className="app">
        <section className="card">
          <h1>Доступна новая версия базы</h1>
          <p>
            Другая вкладка обновила приложение. Скопируйте несохранённые данные перед перезагрузкой.
          </p>
          <button className="primary" onClick={() => location.reload()}>
            Перезагрузить
          </button>
        </section>
      </main>
    )
  if (!data.metadata?.onboardingCompleted) return <Onboarding />
  const titles = {
    shift: 'Заполнить смену',
    cycle: 'Новый рабочий цикл',
    move: 'Перенос смены',
    extra: 'Дополнительная смена',
    plan: 'Время запланированной смены',
    payment: 'Полученная выплата',
    settings: 'Настройки',
    payroll: 'Расчётные периоды',
    erase: 'Очистка данных',
  }
  return (
    <HashRouter>
      <main className="app">
        <div className="top-wordmark">
          <span className="wordmark">
            <BrandMark />
            Shiftly
          </span>
          <span>ваш рабочий ритм</span>
        </div>
        {updates.needRefresh && (
          <div className="update-banner">
            <span>Доступна новая версия Shiftly</span>
            <button className="update-action" disabled={dirty} onClick={updates.apply}>
              <RefreshCw size={17} strokeWidth={2} />
              Обновить
            </button>
          </div>
        )}
        {!data.metadata.installHintDismissed &&
          /iPhone|iPad/.test(navigator.userAgent) &&
          !matchMedia('(display-mode: standalone)').matches && (
            <div className="card install-hint">
              <p>Установите Shiftly: Safari → «Поделиться» → «На экран Домой».</p>
              <button
                className="text-button"
                onClick={() => db.metadata.update('metadata', { installHintDismissed: true })}
              >
                Понятно
              </button>
            </div>
          )}
        <Suspense fallback={<div className="card">Открываем раздел…</div>}>
          <Routes>
            <Route path="/" element={<Home open={open} />} />
            <Route path="/calendar" element={<CalendarPage open={open} />} />
            <Route path="/earnings" element={<EarningsPage open={open} />} />
            <Route path="/settings" element={<SettingsPage open={open} update={updates} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      <nav className="bottom-nav" aria-label="Основная навигация">
        {[
          [House, '/', 'Главная'],
          [CalendarDays, '/calendar', 'Календарь'],
          [ChartNoAxesCombined, '/earnings', 'Заработок'],
          [Settings2, '/settings', 'Настройки'],
        ].map(([Icon, path, label]) => {
          const Component = Icon as typeof House
          return (
            <NavLink
              key={String(path)}
              to={String(path)}
              end
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <span>
                <Component size={22} />
              </span>
              {label as ReactNode}
            </NavLink>
          )
        })}
      </nav>
      {modal && (
        <Sheet title={titles[modal.kind]} onClose={close} dirty={dirty}>
          <div
            onChangeCapture={() => setDirty(true)}
            onClickCapture={(event) => {
              if ((event.target as HTMLElement).closest('button[type="button"]')) setDirty(true)
            }}
          >
            <ModalContent modal={modal} done={done} />
          </div>
        </Sheet>
      )}
    </HashRouter>
  )
}
export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  )
}
