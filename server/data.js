export const metricFields = ['requests', 'errors', 'p95_ms', 'cost_usd']

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const parsed = new Date(value)
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value
}

export function normalizeIdentifier(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export function normalizeData(input) {
  if (!Array.isArray(input)) throw new TypeError('Dataset must be an array')
  const quality = {
    loaded: input.length, retained: 0, excluded: 0, invalidIdentity: 0,
    duplicates: 0, conflictKeys: 0, conflictingRows: 0, normalizedNames: 0,
    missing: 0, invalid: 0, negativeCosts: 0, errorsOverRequests: 0,
    zeroRequests: 0, missingServiceDays: 0,
  }
  const groups = new Map()
  const seen = new Set()
  for (const row of input) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      quality.invalidIdentity++
      continue
    }
    const signature = JSON.stringify(Object.entries(row).sort(([a], [b]) => a.localeCompare(b)))
    if (seen.has(signature)) {
      quality.duplicates++
      continue
    }
    seen.add(signature)
    const { date } = row
    const service = normalizeIdentifier(row.service)
    const region = normalizeIdentifier(row.region)
    if (!isDate(date) || !service || !region) {
      quality.invalidIdentity++
      continue
    }
    if (row.service !== service || row.region !== region) quality.normalizedNames++
    const key = JSON.stringify([date, service, region])
    const group = groups.get(key) ?? []
    group.push({ raw: row, date, service, region })
    groups.set(key, group)
  }

  const records = []
  for (const group of groups.values()) {
    const variants = new Set(group.map(({ raw }) => JSON.stringify(metricFields.map(field => Object.hasOwn(raw, field) ? [raw[field]] : []))))
    if (variants.size > 1) {
      quality.conflictKeys++
      quality.conflictingRows += group.length
      continue
    }
    quality.duplicates += group.length - 1
    const [{ raw, date, service, region }] = group
    const record = { date, service, region }
    for (const field of metricFields) {
      const value = raw[field]
      const count = field === 'requests' || field === 'errors'
      const valid = Number.isFinite(value) && value >= 0 && (!count || Number.isSafeInteger(value))
      record[field] = valid ? value : null
      if (value == null) quality.missing++
      else if (!valid) quality.invalid++
    }
    if (Number.isFinite(raw.cost_usd) && raw.cost_usd < 0) quality.negativeCosts++
    if (record.requests === 0) quality.zeroRequests++
    if (record.requests !== null && record.errors > record.requests) {
      quality.errorsOverRequests++
      quality.invalid++
      record.errors = null
    }
    records.push(record)
  }
  records.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service) || a.region.localeCompare(b.region))
  quality.retained = records.length
  quality.excluded = quality.loaded - quality.retained
  const services = [...new Set(records.map(row => row.service))].sort()
  const startDate = records[0]?.date ?? null
  const endDate = records.at(-1)?.date ?? null
  const serviceDays = new Set(records.map(row => JSON.stringify([row.service, row.date])))
  const dayCount = startDate ? (+new Date(endDate) - +new Date(startDate)) / 86400000 + 1 : 0
  quality.missingServiceDays = services.length * dayCount - serviceDays.size
  return { records, quality, services, startDate, endDate }
}
