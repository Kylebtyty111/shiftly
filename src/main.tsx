import { Component, type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import './styles/app.css'
import './styles/controls.css'
import './styles/feedback.css'

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="app">
        <section className="card">
          <h1>Не удалось открыть Shiftly</h1>
          <p>
            Перезагрузите страницу. Сохранённая база не удаляется. Если ошибка повторяется,
            проверьте разрешение на локальное хранение и наличие свободного места.
          </p>
          <button className="primary" onClick={() => location.reload()}>
            Повторить
          </button>
        </section>
      </main>
    ) : (
      this.props.children
    )
  }
}
const insecure =
  import.meta.env.PROD &&
  location.protocol !== 'https:' &&
  !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
createRoot(document.getElementById('root')!).render(
  insecure ? (
    <main className="app">
      <h1>Откройте Shiftly по HTTPS</h1>
      <p>Для безопасной работы и установки приложения нужен HTTPS-адрес.</p>
    </main>
  ) : (
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  ),
)
