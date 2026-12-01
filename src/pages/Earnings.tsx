import { ChartTooltip } from '../components/ChartTooltip'
import { confirmAction } from '../components/Confirmation'
import { AppSelect, PickerInput } from '../components/controls'
import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Wallet, Download } from 'lucide-react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts'
import { useAppData, useFeedback } from '../app/context'
import { Field, Stat, Empty, PeriodLabel } from '../components/ui'
import { today, monthStart, monthAdd, weekStart, dayAdd, dayDiff, dateLabel } from '../domain/dates'
import { summarize, earnings, money } from '../domain/money'
import { settlementBalance } from '../domain/payroll'
import { deletePayment } from '../services/repository'
import { download } from '../services/backup'
import { csvExport } from '../services/exports'
import type { ModalKind } from '../app/App'
export function EarningsPage({ open }: { open: (m: ModalKind) => void }) {
  const data = useAppData(),
    { run } = useFeedback(),
    [tab, setTab] = useState('overview'),
    [filter, setFilter] = useState('month'),
    [start, setStart] = useState(monthStart(today())),
    [end, setEnd] = useState(today())
  const [paymentMonth, setPaymentMonth] = useState(''),
    [paymentType, setPaymentType] = useState('all'),
    [group, setGroup] = useState('day'),
    [chartMetric, setChartMetric] = useState('total')
  const now = today(),
    month = monthStart(now),
    current = data.periods.find((p) => p.startDate <= now && p.endDateExclusive > now)
  const ranges: Record<string, [string, string]> = {
    today: [now, dayAdd(now, 1)],
    week: [weekStart(now), dayAdd(weekStart(now), 7)],
    month: [month, monthAdd(month, 1)],
    previous: [monthAdd(month, -1), month],
    payroll: [current?.startDate || month, current?.endDateExclusive || monthAdd(month, 1)],
    year: [`${now.slice(0, 4)}-01-01`, `${Number(now.slice(0, 4)) + 1}-01-01`],
    custom: [start, dayAdd(end, 1)],
  }
  const [from, to] = ranges[filter],
    completed = data.shifts.filter((s) => s.completionStatus === 'completed' && s.date <= now),
    shifts = completed.filter((s) => s.date >= from && s.date < to),
    summary = summarize(shifts)
  const previous = summarize(
    completed.filter((s) => s.date >= dayAdd(from, -dayDiff(to, from)) && s.date < from),
  )
  const paid = data.payments
    .filter((p) => p.paymentDate >= from && p.paymentDate < to)
    .reduce((n, p) => n + p.amount, 0)
  const allPaid = data.payments.reduce((n, p) => n + p.amount, 0),
    debt = summarize(completed).employer - allPaid
  const salary = data.periods
    .filter((p) => p.type === 'salary' && p.expectedPaymentDate >= now)
    .sort((a, b) => a.expectedPaymentDate.localeCompare(b.expectedPaymentDate))[0]
  const salaryBalance = salary
    ? settlementBalance(salary, completed, data.allocations, data.periods)
    : undefined
  const best = shifts.reduce<(typeof shifts)[number] | undefined>(
    (a, b) => (!a || earnings(b).total > earnings(a).total ? b : a),
    undefined,
  )
  const points = useMemo(() => {
    const result = new Map<string, { date: string; total: number; tips: number; hours: number }>()
    for (const s of shifts) {
      const key =
        group === 'day' ? s.date : group === 'week' ? weekStart(s.date) : monthStart(s.date)
      const point = result.get(key) || { date: key, total: 0, tips: 0, hours: 0 }
      const e = earnings(s)
      point.total += e.total / 100
      point.tips += e.tips / 100
      point.hours += s.workedMinutes / 60
      result.set(key, point)
    }
    return [...result.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => ({ ...p, label: dateLabel(p.date, group === 'month' ? 'LLL yy' : 'd MMM') }))
  }, [data.shifts, from, to, group])
  const moneyValue = (n: number) => money(Math.round(n), data.settings.currency)
  const stats = [
    ['Почасовой заработок', summary.hourly],
    ['Процент от чеков', summary.commission],
    ['Все чаевые', summary.tips],
    ['Начислено работодателем', summary.employer],
    ['Чаевые получены напрямую', summary.direct],
    ['Чаевые ещё не получены напрямую', summary.pendingDirect],
    ['Выплаты, полученные в эти даты', paid],
  ] as const
  const showPayments = data.payments
    .filter(
      (p) =>
        (!paymentMonth || p.paymentDate.startsWith(paymentMonth)) &&
        (paymentType === 'all' || p.paymentType === paymentType),
    )
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
  const structure = [
    { name: 'Ставка', value: summary.hourly, color: '#8770ad' },
    { name: 'Чеки', value: summary.commission, color: '#72a68e' },
    { name: 'Чаевые', value: summary.tips, color: '#da9d6b' },
  ]
  return (
    <>
      <header className="page-header">
        <p className="eyebrow">РЕЗУЛЬТАТ ВАШЕЙ РАБОТЫ</p>
        <h1>Заработок</h1>
        <p className="muted">Каждая смена складывается в большее</p>
      </header>
      <div className="segmented tabs">
        {[
          ['overview', 'Обзор'],
          ['analytics', 'Аналитика'],
          ['payments', 'Выплаты'],
        ].map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab !== 'payments' && (
        <>
          <Field label="Показать за период">
            <AppSelect value={filter} onChange={(e) => setFilter(e.target.value)}>
              {[
                ['today', 'Сегодня'],
                ['week', 'Текущая неделя'],
                ['month', 'Текущий месяц'],
                ['previous', 'Прошлый месяц'],
                ['payroll', 'Текущий расчётный период'],
                ['year', 'Текущий год'],
                ['custom', 'Свой диапазон'],
              ].map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </AppSelect>
          </Field>
          {filter === 'custom' && (
            <div className="two">
              <Field label="С">
                <PickerInput
                  type="date"
                  value={start}
                  min="1900-01-01"
                  max={end}
                  onChange={(e) => setStart(e.target.value)}
                />
              </Field>
              <Field label="По включительно">
                <PickerInput
                  type="date"
                  value={end}
                  min={start}
                  max="2200-12-31"
                  onChange={(e) => setEnd(e.target.value)}
                />
              </Field>
            </div>
          )}
          {filter === 'payroll' && !current && (
            <p className="inline-hint">Расчётный период ещё не настроен. Показан текущий месяц.</p>
          )}
        </>
      )}
      {tab === 'overview' && (
        <>
          <div className="hero-income">
            <span>Общий заработок</span>
            <strong>{moneyValue(summary.total)}</strong>
            <span>
              {summary.count} смен · {Math.round((summary.minutes / 60) * 100) / 100} ч ·{' '}
              {summary.extra} подработок
            </span>
          </div>
          <section className="card breakdown">
            {stats.map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <b>{moneyValue(value)}</b>
              </div>
            ))}
          </section>
          <div className="card tinted">
            <p className="muted">
              {debt < 0 ? 'Переплата за всё время' : 'Общая задолженность работодателя'}
            </p>
            <h2>{moneyValue(Math.abs(debt))}</h2>
            <p className="muted">
              Начисления по всем заполненным сменам минус все полученные выплаты. Долги прошлых
              периодов сохраняются.
            </p>
          </div>
          {!shifts.length && (
            <Empty
              title="Здесь появится ваш заработок"
              text="Заполните первую смену в календаре. Все суммы будут рассчитаны по вашим записям."
            />
          )}
        </>
      )}
      {tab === 'analytics' &&
        (!shifts.length ? (
          <Empty
            title="Пока нет данных для анализа"
            text="Выберите другой период или заполните смену."
          />
        ) : (
          <>
            <div className="two stats">
              <Stat
                label="В среднем за смену"
                value={moneyValue(Math.round(summary.total / summary.count))}
              />
              <Stat
                label="В среднем за час"
                value={moneyValue(
                  summary.minutes ? Math.round((summary.total * 60) / summary.minutes) : 0,
                )}
              />
              <Stat
                label="Средние чаевые"
                value={moneyValue(Math.round(summary.tips / summary.count))}
              />
              <Stat
                label="Средняя сумма чеков"
                value={moneyValue(Math.round(summary.checks / summary.count))}
              />
            </div>
            <section className="card">
              <h3>Динамика заработка</h3>
              <div className="two">
                <Field label="Группировка">
                  <AppSelect value={group} onChange={(e) => setGroup(e.target.value)}>
                    <option value="day">По дням</option>
                    <option value="week">По неделям</option>
                    <option value="month">По месяцам</option>
                  </AppSelect>
                </Field>
                <Field label="Показатель">
                  <AppSelect value={chartMetric} onChange={(e) => setChartMetric(e.target.value)}>
                    <option value="total">Заработок</option>
                    <option value="tips">Чаевые</option>
                    <option value="hours">Часы</option>
                  </AppSelect>
                </Field>
              </div>
              <div className="chart">
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={points} margin={{ top: 20, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="4 6" vertical={false} stroke="var(--line)" />
                    <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 12 }} />
                    <YAxis tick={{ fill: 'var(--muted)', fontSize: 12 }} />
                    <Tooltip
                      cursor={{
                        stroke: 'var(--accent-ink)',
                        strokeDasharray: '4 4',
                        strokeOpacity: 0.5,
                      }}
                      content={
                        <ChartTooltip
                          currency={data.settings.currency}
                          hours={chartMetric === 'hours'}
                        />
                      }
                      wrapperStyle={{ outline: 'none', zIndex: 5 }}
                    />
                    <Area
                      name={
                        chartMetric === 'hours'
                          ? 'Часы'
                          : chartMetric === 'tips'
                            ? 'Чаевые'
                            : 'Заработок'
                      }
                      dataKey={chartMetric}
                      stroke="var(--accent-ink)"
                      fill="var(--accent)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="card">
              <h3>Из чего складывается доход</h3>
              <div className="chart">
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie
                      data={structure}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={4}
                    >
                      {structure.map((p) => (
                        <Cell fill={p.color} key={p.name} />
                      ))}
                    </Pie>
                    <Tooltip
                      cursor={false}
                      content={<ChartTooltip currency={data.settings.currency} cents />}
                      wrapperStyle={{ outline: 'none', zIndex: 5 }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="breakdown">
                {structure.map((p) => (
                  <div key={p.name}>
                    <span>{p.name}</span>
                    <b>{moneyValue(p.value)}</b>
                  </div>
                ))}
              </div>
            </section>
            <section className="card breakdown">
              <div>
                <span>Лучшая смена</span>
                <b>{best ? dateLabel(best.date, 'd MMMM') : '—'}</b>
              </div>
              <div>
                <span>Максимальный заработок</span>
                <b>{best ? moneyValue(earnings(best).total) : '—'}</b>
              </div>
              <div>
                <span>Сумма чеков</span>
                <b>{moneyValue(summary.checks)}</b>
              </div>
              <div>
                <span>К предыдущему периоду</span>
                <b>
                  {previous.total
                    ? `${(((summary.total - previous.total) / previous.total) * 100).toFixed(1)}%`
                    : 'Нет базы сравнения'}
                </b>
              </div>
            </section>
            <section className="card">
              <h3>Сравнение месяцев</h3>
              <div className="chart">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart
                    margin={{ top: 14, right: 8, left: 0, bottom: 4 }}
                    data={Array.from({ length: 6 }, (_, i) => {
                      const m = monthAdd(month, i - 5)
                      return {
                        label: dateLabel(m, 'LLL'),
                        value:
                          summarize(completed.filter((s) => s.date >= m && s.date < monthAdd(m, 1)))
                            .total / 100,
                      }
                    })}
                  >
                    <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 5" />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: 'var(--muted)', fontSize: 12 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: 'var(--muted)', fontSize: 12 }}
                      width={48}
                      tickFormatter={(v) =>
                        Number(v) >= 1000 ? `${Number(v) / 1000}к` : String(v)
                      }
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--accent-soft)', fillOpacity: 0.6, radius: 8 }}
                      content={<ChartTooltip currency={data.settings.currency} />}
                      wrapperStyle={{ outline: 'none', zIndex: 5 }}
                    />
                    <Bar
                      name="Заработок"
                      dataKey="value"
                      fill="var(--accent-ink)"
                      radius={[8, 8, 0, 0]}
                      maxBarSize={42}
                      activeBar={{
                        fill: 'var(--accent)',
                        stroke: 'var(--accent-ink)',
                        strokeWidth: 1,
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </>
        ))}
      {tab === 'payments' && (
        <>
          {salary && salaryBalance && (
            <section className="card tinted salary-summary">
              <p className="eyebrow">
                К зарплате {dateLabel(salary.expectedPaymentDate, 'd MMMM')}
              </p>
              <strong>{moneyValue(Math.abs(salaryBalance.balance))}</strong>
              <p>
                {salaryBalance.balance < 0
                  ? 'Получено сверх начисленного'
                  : 'Осталось получить на сегодня'}
              </p>
              <div className="breakdown">
                <div>
                  <span>Заработано за цикл</span>
                  <b>{moneyValue(salaryBalance.cycleAccrued)}</b>
                </div>
                <div>
                  <span>Уже получено, включая аванс</span>
                  <b>{moneyValue(salaryBalance.cyclePaid)}</b>
                </div>
                {salaryBalance.opening !== 0 && (
                  <div>
                    <span>Остаток прошлых расчётов</span>
                    <b>{moneyValue(salaryBalance.opening)}</b>
                  </div>
                )}
              </div>
              <small>
                Цикл: <PeriodLabel start={salaryBalance.cycleStart} end={salary.endDateExclusive} />
                . Сумма увеличится после заполнения следующих смен. Прямые чаевые в долг
                работодателя не входят.
              </small>
            </section>
          )}
          <div className="row spread">
            <h2>Полученные деньги</h2>
            <button className="primary" onClick={() => open({ kind: 'payment' })}>
              <Plus size={18} />
              Добавить
            </button>
          </div>
          <div className="two">
            <Field label="Месяц получения">
              <PickerInput
                type="month"
                value={paymentMonth}
                onChange={(e) => setPaymentMonth(e.target.value)}
              />
            </Field>
            <Field label="Тип">
              <AppSelect value={paymentType} onChange={(e) => setPaymentType(e.target.value)}>
                <option value="all">Все</option>
                <option value="advance">Аванс</option>
                <option value="salary">Зарплата</option>
                <option value="other">Другие</option>
              </AppSelect>
            </Field>
          </div>
          {paymentMonth && (
            <button className="text-button" onClick={() => setPaymentMonth('')}>
              Все месяцы
            </button>
          )}
          {showPayments.length ? (
            showPayments.map((p) => (
              <article className="card" key={p.id}>
                <div className="row spread">
                  <div>
                    <p className="muted">
                      {dateLabel(p.paymentDate)} ·{' '}
                      {p.paymentType === 'advance'
                        ? 'Аванс'
                        : p.paymentType === 'salary'
                          ? 'Зарплата'
                          : 'Другая выплата'}
                    </p>
                    <h2>{moneyValue(p.amount)}</h2>
                  </div>
                  <Wallet />
                </div>
                {data.allocations
                  .filter((a) => a.paymentId === p.id)
                  .map((a) => {
                    const period = data.periods.find((p) => p.id === a.payrollPeriodId)
                    return (
                      period && (
                        <p key={a.id} className="muted">
                          <PeriodLabel start={period.startDate} end={period.endDateExclusive} /> ·{' '}
                          {moneyValue(a.allocatedAmount)}
                        </p>
                      )
                    )
                  })}
                {p.note && <p className="note">{p.note}</p>}
                <div className="row">
                  <button
                    className="text-button"
                    onClick={() => open({ kind: 'payment', payment: p })}
                  >
                    <Pencil size={17} />
                    Изменить
                  </button>
                  <button
                    className="text-button danger"
                    onClick={async () => {
                      if (await confirmAction('Удалить выплату и её распределение по периодам?'))
                        run(() => deletePayment(p.id), 'Выплата удалена')
                    }}
                  >
                    <Trash2 size={17} />
                    Удалить
                  </button>
                </div>
              </article>
            ))
          ) : (
            <Empty
              title="Выплат пока нет"
              text="Запишите аванс или зарплату — остаток пересчитается автоматически."
            />
          )}
          <div className="section-title">
            <h2>Сколько осталось получить</h2>
          </div>
          <p className="inline-hint">
            Каждый день заполняйте смены, а здесь записывайте только полученные деньги. К зарплате
            учитывается весь заработок за цикл минус аванс и другие выплаты. История ниже — список
            уже полученных денег.
          </p>
          {!data.periods.length && (
            <p className="muted">Сначала настройте периоды аванса и зарплаты в настройках.</p>
          )}
          {[...data.periods]
            .filter((p) => p.startDate <= now || p.expectedPaymentDate <= monthAdd(now, 2))
            .sort((a, b) => b.startDate.localeCompare(a.startDate))
            .map((p) => {
              const b = settlementBalance(p, completed, data.allocations, data.periods)
              return (
                <article key={p.id} className="card period-card">
                  <div className="row spread">
                    <h3>{p.type === 'advance' ? 'Аванс' : 'Зарплата'}</h3>
                    <span className="pill">{dateLabel(p.expectedPaymentDate, 'd MMM')}</span>
                  </div>
                  <p>
                    <PeriodLabel start={p.startDate} end={p.endDateExclusive} />
                  </p>
                  <div className="breakdown">
                    <div>
                      <span>
                        {p.type === 'salary' ? 'Заработано за цикл' : 'Начислено за период'}
                      </span>
                      <b>{moneyValue(b.cycleAccrued)}</b>
                    </div>
                    <div>
                      <span>Уже получено{p.type === 'salary' ? ', включая аванс' : ''}</span>
                      <b>{moneyValue(b.cyclePaid)}</b>
                    </div>
                    <div>
                      <span>
                        {b.opening !== 0 && (
                          <small>
                            С учётом остатка прошлых расчётов: {moneyValue(b.opening)}.{' '}
                          </small>
                        )}
                        {b.balance < 0 ? 'Переплата' : 'Осталось получить'}
                      </span>
                      <b>{moneyValue(Math.abs(b.balance))}</b>
                    </div>
                  </div>
                </article>
              )
            })}
        </>
      )}
      {tab !== 'payments' && (
        <button
          className="secondary full"
          onClick={async () => {
            if (await confirmAction('Сохранить CSV с финансовой информацией на устройство?'))
              download(
                csvExport(shifts, data.settings.currency),
                `Shiftly_${from}_${dayAdd(to, -1)}.csv`,
                'text/csv;charset=utf-8',
              )
          }}
        >
          <Download size={18} />
          Экспортировать этот период в CSV
        </button>
      )}
    </>
  )
}
