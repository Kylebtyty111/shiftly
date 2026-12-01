import { BrandMark } from '../components/BrandMark'
import { ConfirmationHost } from '../components/Confirmation'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../database/db'
import { defaultSettings } from '../domain/model'
import { initialize } from '../services/repository'
import { CircleAlert, X } from 'lucide-react'

export function useData() {
  return useLiveQuery(
    async () =>
      db.transaction('r', db.tables, async () => ({
        settings: (await db.settings.get('settings')) || defaultSettings(),
        cycles: await db.cycles.toArray(),
        overrides: await db.overrides.toArray(),
        shifts: await db.shifts.toArray(),
        rules: await db.rules.toArray(),
        periods: await db.periods.toArray(),
        payments: await db.payments.toArray(),
        allocations: await db.allocations.toArray(),
        reminders: await db.reminders.toArray(),
        metadata: await db.metadata.get('metadata'),
      })),
    [],
  )
}
export type AppData = NonNullable<ReturnType<typeof useData>>
const DataContext = createContext<AppData | undefined>(undefined)
export const useAppData = () => useContext(DataContext)!
type Feedback = {
  run: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>
  notify: (message: string) => void
  busy: boolean
}
const FeedbackContext = createContext<Feedback | undefined>(undefined)
export const useFeedback = () => useContext(FeedbackContext)!
export function AppProvider({ children }: { children: ReactNode }) {
  const data = useData(),
    [initError, setInitError] = useState(false),
    [toast, setToast] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    initialize().catch(() => setInitError(true))
  }, [])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(''), 7000)
      return () => clearTimeout(timer)
    }
  }, [toast])
  useEffect(() => {
    if (!data) return
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme =
        data.settings.themeMode === 'system'
          ? media.matches
            ? 'dark'
            : 'light'
          : data.settings.themeMode
      document.documentElement.dataset.accent = data.settings.accentColor
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [data?.settings.themeMode, data?.settings.accentColor])
  if (initError)
    return (
      <main className="app">
        <div className="card">
          <CircleAlert />
          <h1>Хранилище недоступно</h1>
          <p>
            Разрешите локальное хранение в браузере и откройте Shiftly снова. Данные не были
            изменены.
          </p>
          <button onClick={() => location.reload()}>Повторить</button>
        </div>
      </main>
    )
  if (!data?.metadata)
    return (
      <main className="loading">
        <BrandMark />
        <p>Открываем ваше пространство…</p>
      </main>
    )
  const run = async (fn: () => Promise<unknown>, message = 'Сохранено') => {
    if (busy) return false
    setBusy(true)
    try {
      await fn()
      if (message) setToast(message)
      return true
    } catch (e) {
      const error = e as Error
      const technical = /Error|Database|IDB|Quota|Schema|Zod|constraint|\[|\{|object/i.test(
        error.message,
      )
      setToast(
        error.name === 'QuotaExceededError'
          ? 'Недостаточно места на устройстве. Освободите место и повторите. Ваши записи сохранены.'
          : technical
            ? 'Не удалось выполнить действие. Проверьте введённые данные и доступность локального хранилища. Существующие данные сохранены.'
            : error.message || 'Не удалось сохранить изменения.',
      )
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <DataContext.Provider value={data}>
      <FeedbackContext.Provider value={{ run, notify: setToast, busy }}>
        {children}
        <ConfirmationHost />
        {toast && (
          <div role="status" className="toast">
            <span>{toast}</span>
            <button
              className="icon-button"
              aria-label="Закрыть сообщение"
              onClick={() => setToast('')}
            >
              <X size={18} />
            </button>
          </div>
        )}
      </FeedbackContext.Provider>
    </DataContext.Provider>
  )
}
