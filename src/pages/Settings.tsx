import { confirmAction } from '../components/Confirmation'
import { AppSelect, PickerInput } from '../components/controls'
import { useEffect, useState } from 'react'
import {
  ShieldCheck,
  Download,
  Upload,
  Database,
  CalendarDays,
  Info,
  RefreshCw,
  Check,
  Share2,
  Trash2,
} from 'lucide-react'
import { useAppData, useFeedback } from '../app/context'
import { Field, PeriodLabel } from '../components/ui'
import { db } from '../database/db'
import { dateLabel, today, monthAdd, dayAdd } from '../domain/dates'
import { backupSchema, type Backup } from '../domain/model'
import { HistoryCleanup } from '../features/HistoryCleanup'
import { validateBackup, exportData, importData, shareOrDownload } from '../services/backup'
import { calendarExport, csvExport } from '../services/exports'
import type { ModalKind } from '../app/App'
import type { UpdateControls } from '../app/updates'

export function SettingsPage({
  open,
  update,
}: {
  open: (m: ModalKind) => void
  update: UpdateControls
}) {
  const data = useAppData(),
    { run, notify, busy } = useFeedback(),
    [pending, setPending] = useState<Backup>(),
    [storage, setStorage] = useState(''),
    [persistent, setPersistent] = useState(false)
  const [exportSpan, setExportSpan] = useState('1'),
    [exportStart, setExportStart] = useState(today()),
    [sharing, setSharing] = useState(false)
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((e) =>
        setStorage(
          `${((e.usage || 0) / 1024 / 1024).toFixed(1)} МБ из доступных ${((e.quota || 0) / 1024 / 1024).toFixed(0)} МБ`,
        ),
      )
      .catch(() => setStorage('Браузер не предоставил оценку'))
    navigator.storage
      ?.persisted?.()
      .then(setPersistent)
      .catch(() => {})
  }, [])
  const backup = async (share = false) => {
    const b = await exportData()
    await shareOrDownload(
      JSON.stringify(b, null, 2),
      `Shiftly_Backup_${today()}.json`,
      'application/json',
      share,
    )
    await db.metadata.update('metadata', { lastBackupAt: new Date().toISOString() })
  }
  const financialConsent = async () =>
    await confirmAction(
      'Файл содержит ваши личные и финансовые данные. Сохранить его? При передаче через системное меню место назначения выбираете вы.',
    )
  return (
    <>
      <header className="page-header">
        <p className="eyebrow">ВАШЕ ЛИЧНОЕ ПРОСТРАНСТВО</p>
        <h1>Настройки</h1>
        <p className="muted">Shiftly подстраивается под вас</p>
      </header>
      <section className="card setting-list">
        <h2>Основное</h2>
        {[
          ['profile', 'Профиль', data.settings.userName || 'Имя, валюта и даты'],
          [
            'worktime',
            'Время смены',
            `${data.settings.defaultShiftStart} — ${data.settings.defaultShiftEnd}`,
          ],
          ['rates', 'Условия заработка', 'Ставка, процент и чаевые'],
          ['theme', 'Оформление', 'Тема и цветовой акцент'],
        ].map(([section, title, sub]) => (
          <button
            className="setting-row"
            key={section}
            onClick={() => open({ kind: 'settings', section })}
          >
            <span>
              <strong>{title}</strong>
              <small>{sub}</small>
            </span>
            <span className="setting-edit">Изменить</span>
          </button>
        ))}
      </section>
      <section className="card">
        <div className="row spread">
          <h2>Рабочий график</h2>
          <CalendarDays size={21} />
        </div>
        <p className="muted">Отдельные подработки, отмены и переносы не сдвигают ваш цикл.</p>
        <button className="secondary full" onClick={() => open({ kind: 'cycle', date: today() })}>
          Начать новый цикл
        </button>
        <details>
          <summary>История циклов · {data.cycles.length}</summary>
          {[...data.cycles]
            .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            .map((c) => (
              <p key={c.id}>
                {c.workDays}/{c.restDays} ·{' '}
                {c.effectiveFrom === '1900-01-01'
                  ? `Базовый цикл от ${dateLabel(c.anchorDate)}`
                  : `Действует с ${dateLabel(c.effectiveFrom)}`}{' '}
                · позиция {c.anchorPhase + 1}
              </p>
            ))}
        </details>
      </section>
      <section className="card">
        <h2>Аванс и зарплата</h2>
        <p className="muted">Правила и созданные периоды сохраняются в истории.</p>
        <button className="secondary full" onClick={() => open({ kind: 'payroll' })}>
          {data.rules.length
            ? 'Новые правила и предварительный просмотр'
            : 'Настроить расчётные периоды'}
        </button>
        <details>
          <summary>История правил · {data.rules.length}</summary>
          {data.rules.map((r) => (
            <p key={r.id}>
              С {r.effectiveFrom === '1900-01-01' ? 'начала учёта' : dateLabel(r.effectiveFrom)} ·
              аванс {r.advance.paymentDay} числа · зарплата {r.salary.paymentDay} числа
            </p>
          ))}
        </details>
        <details>
          <summary>Ближайшие расчётные периоды</summary>
          {data.periods
            .filter(
              (p) =>
                p.expectedPaymentDate >= today() && p.expectedPaymentDate <= monthAdd(today(), 3),
            )
            .sort((a, b) => a.startDate.localeCompare(b.startDate))
            .map((p) => (
              <p key={p.id}>
                <b>
                  {p.type === 'advance' ? 'Аванс' : 'Зарплата'} · {dateLabel(p.expectedPaymentDate)}
                </b>
                <br />
                <PeriodLabel start={p.startDate} end={p.endDateExclusive} />
              </p>
            ))}
        </details>
      </section>
      <section className="card">
        <h2>Напоминания</h2>
        <p className="muted">
          Показываются внутри приложения при открытии. Закрытая PWA на iPhone не создаёт фоновые
          напоминания без сервера. Для напоминаний вне Shiftly экспортируйте события в Календарь.
        </p>
        {data.reminders.map((r) => (
          <div className="reminder-setting" key={r.id}>
            <label className="check-row">
              <input
                type="checkbox"
                checked={r.enabled}
                onChange={(e) =>
                  run(() => db.reminders.put({ ...r, enabled: e.target.checked }), '')
                }
              />
              {
                {
                  shift: 'О ближайшей смене',
                  fill: 'О незаполненных сменах',
                  payment: 'О ближайшей выплате',
                  backup: 'О резервной копии раз в неделю',
                }[r.id]
              }
            </label>
            <div className="two">
              <Field label="Время напоминания">
                <PickerInput
                  type="time"
                  value={r.reminderTime}
                  onChange={(e) => {
                    if (e.target.value)
                      run(() => db.reminders.put({ ...r, reminderTime: e.target.value }), '')
                  }}
                />
              </Field>
              {['shift', 'fill'].includes(r.id) && (
                <Field label={r.id === 'fill' ? 'После окончания, минут' : 'Заранее, минут'}>
                  <input
                    type="number"
                    min="0"
                    max="10080"
                    value={r.offsetMinutes}
                    onChange={(e) => {
                      const n = Number(e.target.value)
                      if (Number.isInteger(n) && n >= 0 && n <= 10080)
                        run(() => db.reminders.put({ ...r, offsetMinutes: n }), '')
                    }}
                  />
                </Field>
              )}
            </div>
          </div>
        ))}
        <h3>Экспорт в календарь</h3>
        <div className="two">
          <Field label="Начиная с">
            <PickerInput
              type="date"
              min="1900-01-01"
              max="2199-12-31"
              value={exportStart}
              onChange={(e) => setExportStart(e.target.value)}
            />
          </Field>
          <Field label="Период">
            <AppSelect value={exportSpan} onChange={(e) => setExportSpan(e.target.value)}>
              <option value="week">Неделя</option>
              <option value="1">Месяц</option>
              <option value="3">Три месяца</option>
              <option value="12">Год</option>
            </AppSelect>
          </Field>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={sharing} onChange={(e) => setSharing(e.target.checked)} />
          Открыть системное меню передачи файла
        </label>
        <button
          className="secondary full"
          onClick={() =>
            run(async () => {
              if (!exportStart) throw new Error('Выберите начальную дату.')
              if (
                !(await confirmAction(
                  'Экспортировать рабочий график? Файл будет сохранён на устройство или передан выбранному вами приложению.',
                ))
              )
                return
              const content = calendarExport(
                exportStart,
                exportSpan === 'week'
                  ? dayAdd(exportStart, 7)
                  : monthAdd(exportStart, Number(exportSpan)),
                data.settings,
                data.cycles,
                data.overrides,
                data.shifts,
                data.reminders.find((r) => r.id === 'shift'),
                {
                  fill: data.reminders.find((r) => r.id === 'fill'),
                  payment: data.reminders.find((r) => r.id === 'payment'),
                  periods: data.periods,
                },
              )
              await shareOrDownload(content, `Shiftly_${exportStart}.ics`, 'text/calendar', sharing)
            }, 'Файл календаря подготовлен')
          }
        >
          <CalendarDays size={18} />
          Экспортировать .ics
        </button>
        <p className="muted">
          После изменения графика повторите экспорт и удалите старые события. События не
          синхронизируются автоматически. Часовой пояс — местный в приложении Календарь. Импорт и
          VALARM нужно проверить на вашем iPhone.
        </p>
      </section>
      <section className="card">
        <div className="row spread">
          <h2>Данные и копии</h2>
          <Database size={21} />
        </div>
        <p className="muted">
          {data.metadata?.lastBackupAt
            ? `Последний экспорт: ${dateLabel(data.metadata.lastBackupAt.slice(0, 10))}. Убедитесь, что файл сохранился.`
            : 'Вы ещё не создавали резервную копию.'}
        </p>
        <div className="form-grid compact-gap">
          <button
            className="secondary"
            disabled={busy}
            onClick={async () => {
              if (await financialConsent())
                run(() => backup(), 'Резервная копия подготовлена. Проверьте сохранённый файл.')
            }}
          >
            <Download size={18} />
            Сохранить резервную копию
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={async () => {
              if (await financialConsent()) run(() => backup(true), 'Резервная копия подготовлена')
            }}
          >
            <Share2 size={18} />
            Передать резервную копию
          </button>
          <label className="file-button secondary">
            <Upload size={18} />
            Выбрать копию для восстановления
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                run(async () => {
                  if (file.size > 10 * 1024 * 1024)
                    throw new Error('Резервная копия слишком большая. Максимум 10 МБ.')
                  let parsed: unknown
                  try {
                    parsed = JSON.parse(await file.text())
                  } catch {
                    throw new Error('Не удалось прочитать JSON-файл.')
                  }
                  const result = backupSchema.safeParse(parsed)
                  if (!result.success)
                    throw new Error('Формат или версия резервной копии не поддерживается.')
                  setPending(validateBackup(result.data))
                }, '')
              }}
            />
          </label>
          <button
            className="secondary"
            onClick={async () => {
              if (await financialConsent())
                run(async () => {
                  const shifts = data.shifts.filter(
                    (s) => s.completionStatus === 'completed' && s.date <= today(),
                  )
                  await shareOrDownload(
                    csvExport(shifts, data.settings.currency),
                    `Shiftly_${today()}.csv`,
                    'text/csv;charset=utf-8',
                  )
                }, 'CSV подготовлен')
            }}
          >
            <Download size={18} />
            Экспорт всех смен в CSV
          </button>
        </div>
        {pending && (
          <div className="import-preview">
            <h3>Проверенная резервная копия</h3>
            <p>
              Создана {dateLabel(pending.createdAt.slice(0, 10))}. Смен: {pending.shifts.length},
              выплат: {pending.payments.length}, циклов: {pending.cycles.length}.
            </p>
            <p>Восстановление полностью заменит текущие данные. Сначала сохраните текущую копию.</p>
            <button
              className="secondary full"
              onClick={() => run(() => backup(), 'Текущая копия подготовлена')}
            >
              Сохранить текущие данные
            </button>
            <button
              className="danger-button full"
              disabled={busy}
              onClick={async () => {
                if (
                  await confirmAction(
                    'Полностью заменить текущие данные проверенной резервной копией? Это действие нельзя отменить без собственной копии.',
                  )
                )
                  run(async () => {
                    await importData(pending)
                    setPending(undefined)
                  }, 'Данные восстановлены')
              }}
            >
              Заменить данные
            </button>
            <button className="text-button" onClick={() => setPending(undefined)}>
              Отменить восстановление
            </button>
          </div>
        )}
        <p className="muted">Занято хранилищем этого сайта: {storage || 'оценка недоступна'}</p>
        <p className="muted">
          {persistent
            ? 'Браузер предоставил постоянное хранение.'
            : 'Постоянное хранение пока не предоставлено.'}{' '}
          Даже с ним нужны резервные копии.
        </p>
        <button
          className="text-button"
          onClick={() =>
            run(async () => {
              const granted = await navigator.storage?.persist?.()
              setPersistent(!!granted)
              notify(
                granted
                  ? 'Постоянное хранение предоставлено'
                  : 'Браузер не предоставил постоянное хранение. Продолжайте создавать копии.',
              )
            }, '')
          }
        >
          Запросить постоянное хранение
        </button>
        <hr />
        <HistoryCleanup backup={() => backup()} />
        <button className="danger-quiet" onClick={() => open({ kind: 'erase' })}>
          <Trash2 size={17} />
          Очистить все данные
        </button>
      </section>
      <section className="card privacy-section" id="privacy">
        <div className="row">
          <ShieldCheck />
          <h2>Конфиденциальность</h2>
        </div>
        <h3>Ваши данные — на вашем устройстве</h3>
        <p>
          Имя, смены, заработок, чаевые, выплаты и настройки хранятся только в IndexedDB этого
          браузера. Shiftly не создаёт аккаунт, не отправляет ваши записи на серверы и не использует
          аналитику, телеметрию или отслеживание.
        </p>
        <p>
          Интернет используется для загрузки статических файлов приложения и проверки обновлений.
          Шрифты, иконки и исполняемые скрипты входят в сборку; внешние CDN не используются.
        </p>
        <p>
          Финансовые файлы сохраняются или передаются только по вашей команде. Системное меню
          позволяет выбрать другое приложение, в том числе облачное хранилище. Место назначения
          контролируете вы.
        </p>
        <p>
          Локальная база не зашифрована самим Shiftly. Её защищают изоляция браузера и блокировка
          устройства. Очистка данных Safari, удаление приложения или нехватка места могут привести к
          потере записей. Храните резервные копии в безопасном месте.
        </p>
        <details>
          <summary>Отдельный домен и перенос данных</summary>
          <p>
            Изоляция IndexedDB определяется источником: протоколом, доменом и портом. Подпапки
            одного домена не изолированы друг от друга. Для отдельного хранилища используйте
            собственный домен или поддомен только для Shiftly.
          </p>
          <p>
            Текущий источник: <code>{location.origin}</code>. После смены домена, браузера или
            устройства импортируйте резервную копию. Данные не переносятся автоматически. В
            production используйте HTTPS.
          </p>
        </details>
      </section>
      <section className="card">
        <div className="row">
          <Info size={21} />
          <h2>О Shiftly</h2>
        </div>
        <p>Версия 1.0.0 · Сделано для вашего ритма</p>
        <p className="muted">
          {update.offlineReady
            ? 'Файлы приложения сохранены для работы без интернета.'
            : 'Офлайн-готовность появится после установки Service Worker production-сборки.'}
        </p>
        <button className="secondary full" onClick={update.check}>
          <RefreshCw size={17} />
          Проверить обновления
        </button>
        {update.needRefresh && (
          <button className="primary full" onClick={update.apply}>
            <Check size={17} />
            Обновить Shiftly
          </button>
        )}
        <details>
          <summary>Установить на iPhone</summary>
          <ol>
            <li>Откройте HTTPS-адрес Shiftly в Safari.</li>
            <li>Нажмите «Поделиться».</li>
            <li>Выберите «На экран Домой».</li>
            <li>Если есть переключатель, включите открытие как веб-приложение.</li>
            <li>Нажмите «Добавить».</li>
          </ol>
          <p>После первой загрузки дождитесь сообщения о готовности офлайн-режима.</p>
        </details>
      </section>
      <footer className="quiet-footer">Ваши смены. Ваши деньги. Ваши данные.</footer>
    </>
  )
}
