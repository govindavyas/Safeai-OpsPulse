const integer = new Intl.NumberFormat('en-US')
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const percent = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export const count = value => value == null ? '—' : integer.format(value)
export const money = value => value == null ? '—' : usd.format(value)
export const rate = value => value == null ? '—' : percent.format(value) + '%'
export const latency = value => value == null ? '—' : decimal.format(value) + ' ms'
export const dateLabel = value => value ? calendar.format(new Date(value)) : '—'
export const period = (start, end) => start && end ? dateLabel(start) + ' – ' + dateLabel(end) + ', ' + end.slice(0, 4) : 'No reporting dates'
