type ChartItem = {
  name?: string | number
  value?: string | number
  color?: string
  dataKey?: string | number
}
export function ChartTooltip({
  active,
  payload,
  label,
  hours = false,
  currency = 'RUB',
  cents = false,
}: {
  active?: boolean
  payload?: readonly ChartItem[]
  label?: string | number
  hours?: boolean
  currency?: string
  cents?: boolean
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tooltip" role="status">
      {label != null && <p className="chart-tooltip-label">{label}</p>}
      {payload.map((item, index) => (
        <div className="chart-tooltip-row" key={index}>
          <span className="chart-tooltip-key">
            <i style={{ background: item.color || 'var(--accent-ink)' }} />
            {item.name || 'Заработок'}
          </span>
          <strong>
            {hours
              ? `${Number(item.value).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ч`
              : new Intl.NumberFormat('ru-RU', {
                  style: 'currency',
                  currency,
                  maximumFractionDigits: 2,
                }).format(Number(item.value) / (cents ? 100 : 1))}
          </strong>
        </div>
      ))}
    </div>
  )
}
