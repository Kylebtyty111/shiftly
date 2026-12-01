import { confirmAction } from '../components/Confirmation'
import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useFeedback } from './context'
export type UpdateControls = {
  needRefresh: boolean
  offlineReady: boolean
  check: () => Promise<void>
  apply: () => Promise<void>
}
export function useUpdates(dirty: boolean): UpdateControls {
  const { notify } = useFeedback(),
    registration = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const [cached, setCached] = useState(false)
  const channel = useRef<BroadcastChannel | undefined>(undefined)
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, r) {
      registration.current = r
    },
    onRegisterError() {
      notify(
        'Не удалось подготовить офлайн-режим. Откройте приложение по HTTPS и повторите проверку.',
      )
    },
    onOfflineReady() {
      notify('Shiftly готов к работе без интернета')
    },
  })
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      setCached(!!navigator.serviceWorker.controller)
      navigator.serviceWorker.ready
        .then((r) => {
          registration.current = r
          setCached(true)
        })
        .catch(() => {})
    }
    if (!('BroadcastChannel' in window)) return
    const c = new BroadcastChannel('shiftly-updates-v1')
    channel.current = c
    c.onmessage = (e) => {
      if (e.data?.type === 'query')
        c.postMessage({ type: 'state', request: e.data.request, dirty: dirtyRef.current })
    }
    return () => c.close()
  }, [])
  const check = async () => {
    try {
      const r = registration.current || (await navigator.serviceWorker?.getRegistration())
      if (!r) {
        notify('Офлайн-режим доступен в production-сборке по HTTPS или localhost.')
        return
      }
      await r.update()
      notify('Проверка выполнена. Если найдена новая версия, появится кнопка обновления.')
    } catch {
      notify('Не удалось проверить обновление. Проверьте подключение к интернету.')
    }
  }
  const apply = async () => {
    if (dirtyRef.current) {
      notify('Сначала сохраните или закройте текущую форму.')
      return
    }
    if (!('BroadcastChannel' in window)) {
      notify('Закройте другие вкладки Shiftly перед обновлением. Затем перезапустите приложение.')
      return
    }
    let otherDirty = false
    const request = crypto.randomUUID(),
      c = channel.current
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'state' && e.data.request === request && e.data.dirty) otherDirty = true
    }
    c?.addEventListener('message', handler)
    c?.postMessage({ type: 'query', request })
    await new Promise((resolve) => setTimeout(resolve, 500))
    c?.removeEventListener('message', handler)
    if (otherDirty || dirtyRef.current) {
      notify('В другой вкладке Shiftly есть несохранённая форма. Сначала сохраните её.')
      return
    }
    if (
      !(await confirmAction(
        'Обновить Shiftly? Закройте другие вкладки приложения. Сохранённые смены и выплаты останутся на устройстве.',
      ))
    )
      return
    try {
      await updateServiceWorker(true)
    } catch {
      notify('Обновление не удалось. Данные сохранены, попробуйте позднее.')
    }
  }
  return { needRefresh, offlineReady: offlineReady || cached, check, apply }
}
