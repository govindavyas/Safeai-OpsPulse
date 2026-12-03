import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeData } from '../server/data.js'
import { buildDashboard, parseFilters, summarize } from '../server/analytics.js'

const row = { date: '2026-10-01', service: 'auth-api', region: 'us-east-1', requests: 100, errors: 4, p95_ms: 50, cost_usd: 1.25 }
const build = (rows, query = {}) => {
  const dataset = normalizeData(rows)
  return buildDashboard(dataset, parseFilters(query, dataset))
}

test('error rate uses paired request counts and ignores invalid errors', () => {
  const { kpis, quality } = build([
    row, { ...row, date: '2026-10-02', requests: 900, errors: 0 },
    { ...row, date: '2026-10-03', requests: 2000, errors: 2001 },
    { ...row, date: '2026-10-04', requests: 0, errors: 0 },
    { ...row, date: '2026-10-05', requests: null, errors: 6, cost_usd: null },
  ])
  assert.deepEqual(kpis, { requests: 3000, errors: 10, pairedRequests: 1000, errorRate: 0.4, cost: 5, costOmissions: 1 })
  assert.equal(quality.errorsOverRequests, 1)
  assert.equal(summarize([{ ...row, requests: 0, errors: 0 }]).errorRate, null)
})

test('filters are inclusive, search is case-insensitive, and missing days and latency are gaps', () => {
  const result = build([
    row, { ...row, date: '2026-10-03', p95_ms: null },
    { ...row, date: '2026-10-02', service: 'search' },
    { ...row, date: '2026-10-04' },
  ], { service: 'auth-api', search: ' AUTH ', startDate: '2026-10-01', endDate: '2026-10-03' })
  assert.equal(result.rowCount, 2)
  assert.deepEqual(result.daily.map(day => day.requests), [100, null, 100])
  assert.deepEqual(result.daily.map(day => day.latency['auth-api']), [50, null, null])
  assert.equal(result.services[0].latency, 50)
})

test('attention compares two calendar windows and honors selected date bounds', () => {
  const rows = Array.from({ length: 14 }, (_, index) => ({
    ...row, date: '2026-10-' + String(index + 1).padStart(2, '0'),
    requests: 1000, errors: index < 7 ? 2 : 6, p95_ms: index < 7 ? 100 : 150,
  }))
  const full = build(rows)
  assert.equal(full.insights[0].name, 'auth-api')
  assert.deepEqual(full.insights[0].signals.map(({ previous, recent }) => [previous, recent]), [[0.2, 0.6], [100, 150]])
  const short = build(rows, { startDate: '2026-10-08' })
  assert.deepEqual(short.insights, [])
  assert.equal(short.services[0].status, 'insufficient')
})

test('empty input and empty filters produce unavailable metrics', () => {
  assert.equal(build([]).kpis.requests, null)
  assert.deepEqual(build([]).daily, [])
  assert.equal(build([row], { search: 'unmatched' }).rowCount, 0)
})

test('rejects malformed, repeated and reversed filters', () => {
  const dataset = normalizeData([row])
  for (const query of [
    { startDate: '2026-10-32' }, { search: ['a', 'b'] }, { service: 'unknown' },
    { startDate: '2026-10-03', endDate: '2026-10-02' }, { unexpected: 'x' },
  ]) assert.throws(() => parseFilters(query, dataset))
})
