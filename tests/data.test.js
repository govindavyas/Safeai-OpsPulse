import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeData } from '../server/data.js'

const row = { date: '2026-10-01', service: 'auth-api', region: 'us-east-1', requests: 100, errors: 4, p95_ms: 50, cost_usd: 1.25 }

test('normalizes names, retains valid fields and removes duplicates', () => {
  const partial = { ...row, service: ' Auth-API ', date: '2026-10-02', p95_ms: null, errors: '4', cost_usd: -2 }
  const { records, quality } = normalizeData([partial, row, { ...row }])
  assert.deepEqual(records, [row, { ...partial, service: 'auth-api', errors: null, cost_usd: null }])
  assert.equal(quality.duplicates, 1)
  assert.equal(quality.normalizedNames, 1)
  assert.equal(quality.missing, 1)
  assert.equal(quality.invalid, 2)
  assert.equal(quality.negativeCosts, 1)
})

test('excludes ambiguous rows, retains equal metrics after normalization, rejects invalid dates', () => {
  const nextDay = { ...row, date: '2026-10-02' }
  const { records, quality } = normalizeData([
    row, { ...row, service: 'AUTH-API', requests: 200 },
    nextDay, { ...nextDay, region: ' US-EAST-1 ' },
    { ...row, date: '2026-02-30' },
  ])
  assert.deepEqual(records, [nextDay])
  assert.equal(quality.conflictKeys, 1)
  assert.equal(quality.conflictingRows, 2)
  assert.equal(quality.duplicates, 1)
  assert.equal(quality.invalidIdentity, 1)
  assert.equal(quality.excluded, 4)
})
