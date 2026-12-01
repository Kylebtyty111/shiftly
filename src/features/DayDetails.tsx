import { confirmAction } from '../components/Confirmation'
import { useState } from 'react'
import { Plus, Pencil, ArrowUpRight, CalendarClock, Coffee, CircleCheck } from 'lucide-react'
import { useAppData, useFeedback } from '../app/context'
import { scheduleDay, dayTypes } from '../domain/schedule'
import { dateLabel, today } from '../domain/dates'
import { earnings, money } from '../domain/money'
import { setDay, undoMove, removeExtra } from '../services/repository'
import type { ModalKind } from '../app/App'
export function DayDetails({ date, open }: { date: string; open: (modal: ModalKind) => void }) {
  const data = useAppData(),
    { run, busy } = useFeedback(),
    [more, setMore] = useState(false)
  const state = scheduleDay(date, data.cycles, data.overrides, data.shifts),
    s = state.shift
  const e = s ? earnings(s) : undefined,
    filled = s?.completionStatus === 'completed'
  return (
    <section className="card day-details">
      <div className="row spread">
        <div>
          <p className="eyebrow">{date === today() ? 'СЕГОДНЯ' : dateLabel(date, 'EEEE')}</p>
          <h2>{dateLabel(date, data.settings.dateFormat === 'short' ? 'dd.MM.yyyy' : 'd MMMM')}</h2>
        </div>
        <span className={`day-icon ${state.type}`}>
          {state.isWork ? filled ? <CircleCheck /> : <CalendarClock /> : <Coffee />}
        </span>
      </div>
      <h3>{dayTypes[state.type]}</h3>
      <p className="muted">
        {state.isWork
          ? `${s?.startTime || state.override?.plannedStart || data.settings.defaultShiftStart} — ${s?.endTime || state.override?.plannedEnd || data.settings.defaultShiftEnd} · ${filled ? 'Смена заполнена' : date < today() ? 'Ожидает заполнения' : 'Запланирована'}`
          : state.override?.relatedDate
            ? `Перенесена на ${dateLabel(state.override.relatedDate)}`
            : 'Время для себя и новых планов'}
      </p>
      {s && e && (
        <>
          <div className="day-finance">
            <strong>{money(e.total, data.settings.currency)}</strong>
            <span>
              {s.workedMinutes / 60} ч · {money(s.hourlyRate, data.settings.currency)}/ч
            </span>
          </div>
          <details>
            <summary>
              Расчёт смены{s.completionStatus === 'cancelled' ? ' · исключена из итогов' : ''}
            </summary>
            <dl className="detail-list">
              <div>
                <dt>Перерыв</dt>
                <dd>{s.breakMinutes} мин</dd>
              </div>
              <div>
                <dt>Сумма чеков</dt>
                <dd>{money(s.checkAmount, data.settings.currency)}</dd>
              </div>
              <div>
                <dt>Процент</dt>
                <dd>{s.commissionPercent / 100}%</dd>
              </div>
              <div>
                <dt>По часовой ставке</dt>
                <dd>{money(e.hourly, data.settings.currency)}</dd>
              </div>
              <div>
                <dt>От чеков</dt>
                <dd>{money(e.commission, data.settings.currency)}</dd>
              </div>
              <div>
                <dt>Чаевые</dt>
                <dd>
                  {money(e.tips, data.settings.currency)} ·{' '}
                  {s.tipsPaymentMode === 'employer'
                    ? 'с выплатой'
                    : s.tipsReceived
                      ? 'получены'
                      : 'не получены'}
                </dd>
              </div>
              <div>
                <dt>От работодателя</dt>
                <dd>{money(e.employer, data.settings.currency)}</dd>
              </div>
            </dl>
          </details>
          {s.note && <p className="note">{s.note}</p>}
        </>
      )}
      <div className="form-grid compact-gap">
        {state.isWork && state.override && !s && (
          <button className="secondary full" onClick={() => open({ kind: 'plan', date })}>
            <Pencil size={18} />
            Изменить время смены
          </button>
        )}
        {!s &&
          !state.override?.relatedOverrideId &&
          (state.type === 'extra' ||
            (state.type === 'cancelled' && state.override?.note === 'extra')) && (
            <button
              className="text-button"
              disabled={busy}
              onClick={async () => {
                if (
                  await confirmAction(
                    'Убрать случайно добавленную подработку? Вернётся обычный день по основному графику, без отметки об отмене.',
                    { title: 'Убрать подработку?', action: 'Убрать подработку' },
                  )
                )
                  await run(
                    () => removeExtra(date),
                    'Подработка убрана. День возвращён по графику.',
                  )
              }}
            >
              Убрать подработку
            </button>
          )}
        {state.isWork && date <= today() && (
          <button className="primary full" onClick={() => open({ kind: 'shift', date })}>
            {filled ? <Pencil size={18} /> : <Plus size={20} />}
            {filled ? 'Редактировать смену' : 'Заполнить смену'}
          </button>
        )}
        {state.type === 'rest' && (
          <button
            className="secondary full"
            disabled={busy}
            onClick={() => open({ kind: 'extra', date })}
          >
            <Plus size={18} />
            Добавить подработку
          </button>
        )}
        {state.type === 'cancelled' && !state.override?.relatedOverrideId && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => run(() => setDay(date, 'restore'), 'Смена восстановлена')}
          >
            Восстановить смену
          </button>
        )}
        <button className="text-button" onClick={() => setMore(!more)} aria-expanded={more}>
          Действия со сменой
        </button>
        {more && (
          <div className="more-actions">
            {state.isWork && (
              <>
                <button className="secondary" onClick={() => open({ kind: 'move', date })}>
                  <ArrowUpRight size={18} />
                  Перенести смену
                </button>
                <button
                  className="danger-quiet"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await confirmAction(
                        s
                          ? 'Отменить смену? Её финансовые данные останутся в записи, но перестанут учитываться в итогах. Их можно восстановить.'
                          : 'Отменить эту смену? Основной цикл не изменится.',
                      )
                    )
                      run(() => setDay(date, 'cancel'), 'Смена отменена; запись сохранена')
                  }}
                >
                  Отменить смену
                </button>
              </>
            )}
            {state.override?.overrideType === 'cancelled' && state.override.relatedOverrideId && (
              <button
                className="secondary"
                onClick={async () => {
                  if (await confirmAction('Вернуть смену и её данные на исходную дату?'))
                    run(() => undoMove(date), 'Перенос отменён')
                }}
              >
                Отменить перенос
              </button>
            )}
            {state.type === 'moved' && (
              <p className="muted">
                Чтобы отменить перенос, откройте исходную дату {state.override?.relatedDate}.
              </p>
            )}
            {date >= today() && (
              <button className="secondary" onClick={() => open({ kind: 'cycle', date })}>
                Начать новый цикл с этой даты
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
