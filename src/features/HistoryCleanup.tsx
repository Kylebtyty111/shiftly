import { useState } from 'react'
import { useAppData, useFeedback } from '../app/context'
import { confirmAction } from '../components/Confirmation'
import { PickerInput } from '../components/controls'
import { Field } from '../components/ui'
import { today, dateLabel } from '../domain/dates'
import { money } from '../domain/money'
import { clearHistoryRange, previewHistoryRemoval } from '../services/history'

export function HistoryCleanup({ backup }: { backup: () => Promise<void> }) {
  const month = today().slice(0, 7)
  const [from, setFrom] = useState(month)
  const [through, setThrough] = useState(month)
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewHistoryRemoval>>>()
  const { settings } = useAppData()
  const { run, busy } = useFeedback()
  const balanceLabel = (balance: number) =>
    `${balance < 0 ? 'переплата' : 'осталось получить'} ${money(Math.abs(balance), settings.currency)}`
  const count = preview ? preview.removedShifts.length + preview.removedPayments.length : 0
  return (
    <details>
      <summary>Очистить историю за период</summary>
      <div className="form-grid compact-gap">
        <p className="muted">
          Удаляются записи о сменах и выплатах за выбранные месяцы вместе с заметками и
          распределениями удалённых выплат. Выплаты выбираются по дате получения. График и настройки
          сохраняются.
        </p>
        <div className="two">
          <Field label="С месяца">
            <PickerInput
              type="month"
              required
              value={from}
              min="1900-01"
              max={through}
              onChange={(event) => {
                setFrom(event.target.value)
                setPreview(undefined)
              }}
            />
          </Field>
          <Field label="По месяц включительно">
            <PickerInput
              type="month"
              required
              value={through}
              min={from}
              max={month}
              onChange={(event) => {
                setThrough(event.target.value)
                setPreview(undefined)
              }}
            />
          </Field>
        </div>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              setPreview(await previewHistoryRemoval(from, through))
            }, '')
          }
        >
          Проверить период
        </button>
        {preview && (
          <div className="import-preview">
            <p role="status">
              {count
                ? `Будут удалены смены (${preview.removedShifts.length}) и выплаты (${preview.removedPayments.length}).`
                : 'За выбранные месяцы нет записей для удаления.'}
            </p>
            {count > 0 && (
              <>
                <p>
                  Сейчас {balanceLabel(preview.before)}. После очистки {balanceLabel(preview.after)}
                  .
                </p>
                <p>
                  Итоги и расчётные периоды будут пересчитаны по оставшимся записям. Перед очисткой
                  сохрани JSON-копию и убедись, что файл появился в «Файлах».
                </p>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => run(backup, 'Копия подготовлена. Проверьте сохранённый файл.')}
                >
                  Сохранить резервную копию
                </button>
                <button
                  type="button"
                  className="danger-button"
                  disabled={busy}
                  onClick={async () => {
                    const range = `с ${dateLabel(`${from}-01`, 'LLLL yyyy')} по ${dateLabel(`${through}-01`, 'LLLL yyyy')}`
                    const confirmed = await confirmAction(
                      `Удалить историю ${range} включительно? После очистки ${balanceLabel(preview.after)}. Чтобы вернуть удалённые записи, понадобится резервная копия.`,
                      {
                        title: 'Очистить историю?',
                        action: 'Удалить записи',
                        danger: true,
                        kind: 'delete',
                      },
                    )
                    if (confirmed) {
                      await run(
                        () => clearHistoryRange(from, through, preview),
                        'История за выбранный период очищена',
                      )
                      setPreview(undefined)
                    }
                  }}
                >
                  Очистить выбранный период
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </details>
  )
}
