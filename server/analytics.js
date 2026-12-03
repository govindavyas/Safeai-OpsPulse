import { isDate, normalizeIdentifier } from './data.js'

const dayMs = 86400000
const shiftDate = (date, days) => new Date(+new Date(date) + days * dayMs).toISOString().slice(0, 10)
const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null

function groupBy(rows, field) {
  const groups = new Map()
  for (const row of rows) {
    const key = row[field]
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return groups
}

export function parseFilters(query, dataset) {
  const allowed = ['service', 'startDate', 'endDate', 'search']
  for (const [key, value] of Object.entries(query)) {
    if (!allowed.includes(key) || typeof value !== 'string' || value.length > 100) {
      throw new Error('Use a single valid value for each supported filter.')
    }
  }
  const service = normalizeIdentifier(query.service)
  if (service && !dataset.services.includes(service)) throw new Error('Unknown service.')
  for (const key of ['startDate', 'endDate']) {
    if (query[key] !== undefined && !isDate(query[key])) throw new Error('Dates must be valid YYYY-MM-DD values.')
  }
  const startDate = query.startDate ?? dataset.startDate
  const endDate = query.endDate ?? dataset.endDate
  if (startDate && endDate && startDate > endDate) throw new Error('Start date must be on or before end date.')
  return { service, startDate, endDate, search: normalizeIdentifier(query.search) }
}

export function summarize(rows) {
  let requests = null
  let errors = null
  let pairedRequests = 0
  let pairedErrors = 0
  let cost = null
  let costOmissions = 0
  for (const row of rows) {
    if (row.requests !== null) requests = (requests ?? 0) + row.requests
    if (row.errors !== null) errors = (errors ?? 0) + row.errors
    if (row.requests !== null && row.errors !== null) {
      pairedRequests += row.requests
      pairedErrors += row.errors
    }
    if (row.cost_usd === null) costOmissions++
    else cost = (cost ?? 0) + row.cost_usd
  }
  return { requests, errors, pairedRequests, errorRate: pairedRequests ? pairedErrors / pairedRequests * 100 : null, cost, costOmissions }
}

const dailyLatency = rows => average(rows.flatMap(row => row.p95_ms === null ? [] : [row.p95_ms]))

function windowMetrics(rows) {
  const days = groupBy(rows, 'date')
  const latencies = [...days.values()].map(dailyLatency).filter(value => value !== null)
  const errorDays = [...days.values()].filter(day => summarize(day).pairedRequests > 0).length
  const { errorRate, pairedRequests } = summarize(rows)
  return {
    errorRate: errorDays >= 5 && pairedRequests >= 1000 ? errorRate : null,
    latency: latencies.length >= 5 ? average(latencies) : null,
  }
}

function compare(rows, endDate) {
  const recentStart = shiftDate(endDate, -6)
  const previousStart = shiftDate(endDate, -13)
  const previous = windowMetrics(rows.filter(row => row.date >= previousStart && row.date < recentStart))
  const recent = windowMetrics(rows.filter(row => row.date >= recentStart))
  const signals = []
  const errorComparable = previous.errorRate !== null && recent.errorRate !== null
  const latencyComparable = previous.latency > 0 && recent.latency !== null
  if (errorComparable) {
    const change = recent.errorRate - previous.errorRate
    if (change >= 0.2 && change >= previous.errorRate * 0.5) {
      signals.push({ metric: 'Error rate', previous: previous.errorRate, recent: recent.errorRate, score: change / 0.2 })
    }
  }
  if (latencyComparable) {
    const change = recent.latency / previous.latency - 1
    if (change >= 0.3) {
      signals.push({ metric: 'Average daily p95', previous: previous.latency, recent: recent.latency, score: change / 0.3 })
    }
  }
  return {
    status: signals.length ? 'deteriorating' : errorComparable && latencyComparable ? 'stable' : 'insufficient',
    score: signals.reduce((sum, signal) => sum + signal.score, 0),
    signals,
  }
}

export function buildDashboard(dataset, filters) {
  const { service, search, startDate, endDate } = filters
  const rows = dataset.records.filter(row =>
    (!service || row.service === service) && row.service.includes(search) &&
    (!startDate || row.date >= startDate) && (!endDate || row.date <= endDate))
  const byService = groupBy(rows, 'service')
  const byDate = groupBy(rows, 'date')
  const serviceRows = [...byService.entries()].map(([name, group]) => ({
    name,
    regions: [...new Set(group.map(row => row.region))].sort(),
    ...summarize(group),
    latency: average([...groupBy(group, 'date').values()].map(dailyLatency).filter(value => value !== null)),
    ...compare(group, endDate),
  })).sort((a, b) => b.score - a.score || (b.errorRate ?? -1) - (a.errorRate ?? -1) || a.name.localeCompare(b.name))

  const daily = []
  let date = startDate && dataset.startDate ? [startDate, dataset.startDate].sort().at(-1) : null
  const lastDay = endDate && dataset.endDate ? [endDate, dataset.endDate].sort()[0] : null
  while (date && lastDay && date <= lastDay) {
    const day = byDate.get(date) ?? []
    const groups = groupBy(day, 'service')
    const { requests, errorRate } = summarize(day)
    daily.push({
      date, requests, errorRate,
      latency: Object.fromEntries(serviceRows.map(({ name }) => [name, dailyLatency(groups.get(name) ?? [])])),
    })
    if (date === lastDay) break
    date = shiftDate(date, 1)
  }
  return {
    filters, rowCount: rows.length, kpis: summarize(rows), daily, services: serviceRows,
    insights: serviceRows.filter(row => row.signals.length).map(({ name, signals }) => ({ name, signals })),
    comparison: endDate && rows.length ? {
      previousStart: shiftDate(endDate, -13), recentStart: shiftDate(endDate, -6), endDate,
    } : null,
    quality: dataset.quality,
  }
}
