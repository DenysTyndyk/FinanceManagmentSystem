const RATES = {
  PLN: 1,
  EUR: 1 / 4.28,
  USD: 1 / 3.95,
}

export function convertFromPln(amount, currency) {
  return amount * (RATES[currency] ?? 1)
}

export function formatParts(amount) {
  const sign = amount < 0 ? '-' : ''
  const [whole, cents] = Math.abs(amount).toFixed(2).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return { sign, grouped, cents }
}

export function formatMoney(amountPln, currency, { signMode = 'minus' } = {}) {
  const parts = formatParts(convertFromPln(amountPln, currency))
  let prefix = parts.sign
  if (signMode === 'always' && amountPln > 0) prefix = '+'
  if (signMode === 'spaced') {
    prefix = amountPln > 0 ? '+ ' : '- '
  }
  // Polski zapis: spacja między tysiącami, przecinek przed groszami (np. 1 234,56)
  return `${prefix}${parts.grouped},${parts.cents}`
}

// Procent z jednym miejscem po przecinku w polskim zapisie (np. 12,5)
export function formatPercent(value) {
  return String(value).replace('.', ',')
}
