import { useEffect, useState } from 'react'
import Sidebar from '../components/Sidebar'
import ExpenseCalendar from '../components/ExpenseCalendar'
import ExpenseCharts from '../components/ExpenseCharts'
import { CHART_TYPES } from '../chartTypes'
import { IconChevron, IconMenu } from '../components/Icons'
import { api, errorMessage } from '../api'
import { formatMoney } from '../format'

const CURRENCIES = ['PLN', 'EUR', 'USD']

const POLISH_MONTH_SHORT = [
  'Sty', 'Lut', 'Mar', 'Kwi', 'Maj', 'Cze',
  'Lip', 'Sie', 'Wrz', 'Paź', 'Lis', 'Gru'
]

const POLISH_MONTH_FULL = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
]

const CHART_IDS = CHART_TYPES.map((chart) => chart.id)

export default function Reports({ preferredChart, onChartChange }) {
  const [currency, setCurrency] = useState('PLN')
  const [menu, setMenu] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [chartError, setChartError] = useState('')
  const chartType = CHART_IDS.includes(preferredChart) ? preferredChart : 'pie'

  // Wybór miesiąca w formacie YYYY-MM
  const [currentMonth, setCurrentMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [reportsData, setReportsData] = useState(null)
  // Błąd zapamiętany razem z miesiącem — po zmianie miesiąca stary błąd sam przestaje być pokazywany
  const [failedLoad, setFailedLoad] = useState({ month: null, message: '' })
  const loadError = failedLoad.month === currentMonth ? failedLoad.message : ''

  useEffect(() => {
    let active = true
    api.reports(currentMonth).then((res) => {
      if (!active) return
      if (res.ok) setReportsData(res.data)
      else setFailedLoad({ month: currentMonth, message: errorMessage(res.data, 'Nie udało się pobrać wydatków.') })
    })
    return () => {
      active = false
    }
  }, [currentMonth])

  // Zmiana typu wykresu: od razu na ekranie, potem zapis na koncie (cofnięcie przy błędzie)
  async function changeChartType(type) {
    if (type === chartType) return
    const previous = chartType
    setChartError('')
    onChartChange(type)
    const res = await api.savePreferences({ preferredChart: type })
    if (!res.ok) {
      onChartChange(previous)
      setChartError(errorMessage(res.data, 'Nie udało się zapisać typu wykresu.'))
    }
  }

  const [yearStr, monthStr] = currentMonth.split('-')
  const monthNum = parseInt(monthStr, 10) || 1
  // Dane z poprzedniego miesiąca nie są pokazywane, dopóki nie przyjdą nowe
  const chartData = reportsData?.month === currentMonth ? reportsData : null

  return (
    <div className="shell">
      {sidebarOpen ? (
        <button
          type="button"
          className="scrim"
          aria-label="Zamknij menu"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className="content">
        <header className="topbar">
          <div>
            <div className="title-row">
              <button
                type="button"
                className="nav-toggle"
                aria-label="Otwórz menu"
                onClick={() => setSidebarOpen(true)}
              >
                <IconMenu />
              </button>
              <h1>Raporty</h1>
            </div>
            <div className="subtitle">Diagramy i analiza wydatków w czasie</div>
          </div>
        </header>

        <section className="grid-top" style={{ gridTemplateColumns: '1fr' }}>
          <article className="card">
            <div className="card-head">
              <div>
                <h2>Wydatki w miesiącu</h2>
                <div className="chart-subtitle">
                  {POLISH_MONTH_FULL[monthNum - 1]} {yearStr}
                  {chartData ? ` · razem ${formatMoney(chartData.total_expenses, currency)} ${currency}` : ''}
                </div>
              </div>
              <div className="chart-controls">
                <div className="popover" data-popover-root>
                  <button
                    type="button"
                    className="currency-btn"
                    aria-expanded={menu}
                    aria-haspopup="menu"
                    onClick={() => setMenu((value) => !value)}
                  >
                    {currency}
                    <IconChevron />
                  </button>
                  {menu ? (
                    <div className="menu menu-end" role="menu">
                      {CURRENCIES.map((code) => (
                        <button
                          key={code}
                          type="button"
                          role="menuitem"
                          className={code === currency ? 'is-selected' : ''}
                          onClick={() => {
                            setCurrency(code)
                            setMenu(false)
                          }}
                        >
                          {code}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="segment" role="tablist" aria-label="Typ wykresu">
                  {CHART_TYPES.map((chart) => (
                    <button
                      key={chart.id}
                      type="button"
                      role="tab"
                      aria-selected={chartType === chart.id}
                      className={chartType === chart.id ? 'is-on' : ''}
                      onClick={() => changeChartType(chart.id)}
                    >
                      {chart.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {chartError ? <div className="chart-error" role="alert">{chartError}</div> : null}

            <div className="chart">
              {loadError ? (
                <div className="chart-empty" role="alert">{loadError}</div>
              ) : (
                <ExpenseCharts
                  type={chartType}
                  data={chartData}
                  currency={currency}
                  monthLabel={POLISH_MONTH_SHORT[monthNum - 1]}
                />
              )}
            </div>
          </article>
        </section>

        {/* Kalendarz wydatków i heatmapa */}
        <section className="reports-calendar-section" style={{ marginTop: 24 }}>
          <ExpenseCalendar
            month={currentMonth}
            onMonthChange={setCurrentMonth}
            data={reportsData}
            currency={currency}
            mini={false}
          />
        </section>
      </main>
    </div>
  )
}
