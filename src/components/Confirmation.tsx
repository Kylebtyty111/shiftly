import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { CircleHelp, Download, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react'

type Options = {
  title: string
  action: string
  danger?: boolean
  kind?: 'update' | 'export' | 'delete'
}
type Request = Options & { id: number; message: string; resolve: (answer: boolean) => void }
let serial = 0
const queue: Request[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = () => queue[0]
function describe(message: string): Options {
  if (/Обновить Shiftly/.test(message))
    return { title: 'Новая версия Shiftly', action: 'Обновить', kind: 'update' }
  if (/Закрыть форму/.test(message))
    return { title: 'Изменения не сохранены', action: 'Закрыть без сохранения', danger: true }
  if (/Удалить выплату/.test(message))
    return { title: 'Удалить выплату?', action: 'Удалить выплату', danger: true, kind: 'delete' }
  if (/Все локальные/.test(message))
    return { title: 'Очистить данные?', action: 'Удалить все данные', danger: true, kind: 'delete' }
  if (/Полностью заменить/.test(message))
    return { title: 'Восстановить из копии?', action: 'Заменить данные', danger: true }
  if (/Отменить.*смену/.test(message))
    return { title: 'Отменить смену?', action: 'Отменить смену', danger: true }
  if (/Вернуть смену/.test(message)) return { title: 'Отменить перенос?', action: 'Вернуть смену' }
  if (/Перенести смену/.test(message)) return { title: 'Перенести смену?', action: 'Перенести' }
  if (/Начать новый график/.test(message))
    return { title: 'Начать новый цикл?', action: 'Начать цикл' }
  if (/Экспортировать рабочий/.test(message))
    return { title: 'Экспорт календаря', action: 'Экспортировать', kind: 'export' }
  if (/Файл содержит|Сохранить CSV/.test(message))
    return { title: 'Сохранить файл?', action: 'Продолжить', kind: 'export' }
  return { title: 'Подтвердить действие', action: 'Подтвердить' }
}
export function confirmAction(message: string, options?: Partial<Options>): Promise<boolean> {
  return new Promise((resolve) => {
    queue.push({ ...describe(message), ...options, id: ++serial, message, resolve })
    emit()
  })
}
function answer(id: number, result: boolean) {
  if (queue[0]?.id !== id) return
  const request = queue.shift()!
  emit()
  request.resolve(result)
}
function ConfirmationDialog({ request }: { request: Request }) {
  const ref = useRef<HTMLDialogElement>(null),
    cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const dialog = ref.current!,
      previous = document.activeElement as HTMLElement | null
    dialog.showModal()
    cancel.current?.focus()
    return () => {
      dialog.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  const Icon =
    request.kind === 'update'
      ? RefreshCw
      : request.kind === 'export'
        ? Download
        : request.kind === 'delete'
          ? Trash2
          : request.danger
            ? CircleHelp
            : ShieldCheck
  return (
    <dialog
      ref={ref}
      className={`confirmation ${request.danger ? 'confirmation-danger' : ''}`}
      aria-labelledby="confirmation-title"
      aria-describedby="confirmation-message"
      onCancel={(event) => {
        event.preventDefault()
        answer(request.id, false)
      }}
    >
      <button
        type="button"
        className="icon-button confirmation-close"
        aria-label="Закрыть подтверждение"
        onClick={() => answer(request.id, false)}
      >
        <X size={20} />
      </button>
      <div className="confirmation-icon">
        <Icon size={27} strokeWidth={1.7} />
      </div>
      <h2 id="confirmation-title">{request.title}</h2>
      <p id="confirmation-message">{request.message}</p>
      <div className="confirmation-actions">
        <button
          ref={cancel}
          type="button"
          className="secondary"
          onClick={() => answer(request.id, false)}
        >
          Назад
        </button>
        <button
          type="button"
          className={request.danger ? 'danger-button' : 'primary'}
          onClick={() => answer(request.id, true)}
        >
          {request.action}
        </button>
      </div>
    </dialog>
  )
}
export function ConfirmationHost() {
  const request = useSyncExternalStore(subscribe, snapshot, () => undefined)
  return request
    ? createPortal(<ConfirmationDialog key={request.id} request={request} />, document.body)
    : null
}
