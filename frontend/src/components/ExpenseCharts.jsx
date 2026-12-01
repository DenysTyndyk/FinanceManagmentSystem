import { formatMoney, formatPercent } from '../format'

// Kolory zapasowe dla kategorii bez własnego koloru
const FALLBACK_COLORS = ['#3b6ff5', '#179a54', '#f5b40b', '#ef4d5a', '#8b5cf6', '#06b6d4', '#f97316', '#64748b']

function withColors(categories) {
  return categories.map((cat, index) => ({
    ...cat,
    color: cat.color || FALLBACK_COLORS[index % FALLBACK_COLORS.length],
  }))
}

// Wykres kołowy (pierścieniowy): udział kategorii w sumie miesiąca
const PIE_OUTER = 85
const PIE_INNER = 55

// Punkt na okręgu o promieniu r; kąt 0 = góra, rośnie zgodnie z ruchem wskazówek zegara
function piePoint(angle, r) {
  return `${(100 + r * Math.sin(angle)).toFixed(3)} ${(100 - r * Math.cos(angle)).toFixed(3)}`
}

// Wycinek pierścienia jako wypełniona ścieżka (zamiast przerywanej linii — bez artefaktów przy małych udziałach)
function ringSlicePath(start, end) {
  const largeArc = end - start > Math.PI ? 1 : 0
  return [
    `M ${piePoint(start, PIE_OUTER)}`,
    `A ${PIE_OUTER} ${PIE_OUTER} 0 ${largeArc} 1 ${piePoint(end, PIE_OUTER)}`,
    `L ${piePoint(end, PIE_INNER)}`,
    `A ${PIE_INNER} ${PIE_INNER} 0 ${largeArc} 0 ${piePoint(start, PIE_INNER)}`,
    'Z',
  ].join(' ')
}

function PieChart({ categories, total, currency }) {
  // Kąt początku i końca każdego wycinka liczony z góry (bez modyfikacji zmiennych w JSX)
  const items = withColors(categories).reduce((acc, cat) => {
    const start = acc.length > 0 ? acc[acc.length - 1].end : 0
    const end = start + (total > 0 ? (cat.amount / total) * 2 * Math.PI : 0)
    return [...acc, { ...cat, start, end }]
  }, [])
  const ringRadius = (PIE_OUTER + PIE_INNER) / 2
  const ringWidth = PIE_OUTER - PIE_INNER

  return (
    <div className="pie-wrap">
      <svg className="pie-svg" viewBox="0 0 200 200" role="img" aria-label="Udział kategorii w wydatkach miesiąca">
        <circle cx="100" cy="100" r={ringRadius} fill="none" stroke="#eef1f6" strokeWidth={ringWidth} />
        {items.map((cat) => {
          const tooltip = `${cat.name}: ${formatMoney(cat.amount, currency)} ${currency} (${formatPercent(cat.share)}%)`
          // Jedna kategoria = pełny pierścień (łuk o tym samym początku i końcu nie zostałby narysowany)
          if (items.length === 1) {
            return (
              <circle key={cat.id} cx="100" cy="100" r={ringRadius} fill="none" stroke={cat.color} strokeWidth={ringWidth}>
                <title>{tooltip}</title>
              </circle>
            )
          }
          return (
            <path key={cat.id} d={ringSlicePath(cat.start, cat.end)} fill={cat.color} className="pie-slice">
              <title>{tooltip}</title>
            </path>
          )
        })}
        <text x="100" y="96" textAnchor="middle" className="pie-total-label">
          Razem
        </text>
        <text x="100" y="116" textAnchor="middle" className="pie-total-value">
          {formatMoney(total, currency)}
        </text>
      </svg>
      <ul className="chart-legend">
        {items.map((cat) => (
          <li key={cat.id}>
            <span className="legend-dot" style={{ background: cat.color }} />
            <span className="legend-name">{cat.name}</span>
            <span className="legend-value">
              {formatMoney(cat.amount, currency)} {currency}
            </span>
            <span className="legend-share">{formatPercent(cat.share)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Wykres słupkowy (poziomy): suma wydatków na kategorię
function CategoryBarChart({ categories, currency }) {
  const items = withColors(categories)
  const max = Math.max(...items.map((cat) => cat.amount), 0)

  return (
    <ul className="hbar-list" aria-label="Suma wydatków na kategorię">
      {items.map((cat) => (
        <li key={cat.id} className="hbar-row">
          <span className="hbar-name">{cat.name}</span>
          <span className="hbar-track">
            <span
              className="hbar-fill"
              style={{ width: `${max > 0 ? Math.max((cat.amount / max) * 100, 1) : 0}%`, background: cat.color }}
            />
          </span>
          <span className="hbar-value">
            {formatMoney(cat.amount, currency)} {currency}
          </span>
        </li>
      ))}
    </ul>
  )
}

// Wykres liniowy: wydatki dzień po dniu w miesiącu
function DailyLineChart({ days, currency, monthLabel }) {
  const width = 600
  const height = 180
  const max = Math.max(...days.map((d) => d.total_amount), 0)
  const step = days.length > 1 ? width / (days.length - 1) : width
  const points = days.map((d, i) => {
    const x = i * step
    const y = max > 0 ? height - (d.total_amount / max) * (height - 8) : height
    return [x, y]
  })
  const line = points.map(([x, y]) => `${x},${y}`).join(' ')
  const area = `0,${height} ${line} ${width},${height}`
  const lastDay = days.length

  return (
    <div className="line-chart">
      <div className="line-max">
        max {formatMoney(max, currency)} {currency}
      </div>
      <div className="line-plot">
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          <polygon points={area} className="line-area" />
          <polyline points={line} className="line-path" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Przezroczyste kolumny dni z podpowiedzią po najechaniu */}
        <div className="line-hover" role="list" aria-label="Wydatki dzień po dniu">
          {days.map((d) => (
            <div key={d.day} className="line-day" role="listitem">
              <span
                className="line-dot"
                style={{ bottom: `${max > 0 ? (d.total_amount / max) * ((height - 8) / height) * 100 : 0}%` }}
              />
              <span className="bar-tip">
                {d.day} {monthLabel} · {formatMoney(d.total_amount, currency)} {currency}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="chart-axis">
        <span>1 {monthLabel}</span>
        <span>15 {monthLabel}</span>
        <span>
          {lastDay} {monthLabel}
        </span>
      </div>
    </div>
  )
}

export default function ExpenseCharts({ type, data, currency, monthLabel }) {
  if (!data) return <div className="chart-empty">Ładowanie…</div>
  if (!(data.total_expenses > 0)) return <div className="chart-empty">Brak wydatków w tym miesiącu</div>

  const categories = data.categories ?? []
  if (type === 'bar') return <CategoryBarChart categories={categories} currency={currency} />
  if (type === 'line') return <DailyLineChart days={data.daily_expenses ?? []} currency={currency} monthLabel={monthLabel} />
  return <PieChart categories={categories} total={data.total_expenses} currency={currency} />
}
