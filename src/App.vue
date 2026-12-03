<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import TrendChart from './components/TrendChart.vue'
import ServiceTable from './components/ServiceTable.vue'
import { count, dateLabel, latency, money, period, rate } from './format.js'

const metadata = ref(null)
const dashboard = ref(null)
const filters = reactive({ service: '', startDate: '', endDate: '', search: '' })
const busy = ref(true)
const error = ref('')
const filtersHeading = ref(null)
const dataError = computed(() => filters.startDate && filters.endDate && filters.startDate > filters.endDate
  ? 'Choose an end date on or after the start date.' : '')
const pendingFilters = computed(() => dashboard.value && Object.keys(filters).some(key => filters[key].trim().toLowerCase() !== (dashboard.value.filters[key] ?? '')))
let activeRequest

async function readJson(url, signal) {
  const response = await fetch(url, { signal })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'The reporting API returned an error.')
  return result
}

async function apply() {
  if (dataError.value) return
  activeRequest?.abort()
  const request = new AbortController()
  activeRequest = request
  busy.value = true
  error.value = ''
  try {
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value.trim()))
    const result = await readJson('/api/dashboard?' + params, request.signal)
    if (activeRequest === request) dashboard.value = result
  } catch (failure) {
    if (activeRequest === request && failure.name !== 'AbortError') error.value = failure.message
  } finally {
    if (activeRequest === request) busy.value = false
  }
}

async function initialize() {
  busy.value = true
  error.value = ''
  try {
    metadata.value = await readJson('/api/services')
    reset()
  } catch {
    error.value = 'Could not load the reporting period. Check that OpsPulse is running, then try again.'
    busy.value = false
  }
}

function reset() {
  Object.assign(filters, { service: '', search: '', startDate: metadata.value.startDate ?? '', endDate: metadata.value.endDate ?? '' })
  return apply()
}

async function investigate(name) {
  filters.service = name
  filters.search = ''
  if (dashboard.value) {
    filters.startDate = dashboard.value.filters.startDate ?? ''
    filters.endDate = dashboard.value.filters.endDate ?? ''
  }
  apply()
  await nextTick()
  filtersHeading.value?.focus()
}

const cards = computed(() => {
  const metrics = dashboard.value?.kpis
  const omissions = metrics?.costOmissions ?? 0
  return [
    { key: 'requests', label: 'Total requests', value: count(metrics?.requests), detail: 'Across matching service records' },
    { key: 'errors', label: 'Error rate', value: rate(metrics?.errorRate), detail: metrics?.pairedRequests ? count(metrics.pairedRequests) + ' requests with paired error counts' : 'Requires valid paired counts and traffic' },
    { key: 'cost', label: 'Total operational cost', value: money(metrics?.cost), detail: omissions ? count(omissions) + ' matching cost ' + (omissions === 1 ? 'value excluded' : 'values excluded') : 'Reported operational spend in USD', warning: omissions > 0 },
  ]
})
const signalValue = (signal, value) => signal.metric === 'Error rate' ? rate(value) : latency(value)
onMounted(initialize)
</script>

<template>
  <a class="skip" href="#main">Skip to dashboard</a>
  <header class="topbar" id="top">
    <div class="shell topbar-inner">
      <a href="#top" class="brand" aria-label="OpsPulse dashboard">
        <span class="brand-mark"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 12h4l3-6 4 12 3-6h4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        OpsPulse
      </a>
      <nav v-if="dashboard && !busy && !error" aria-label="Dashboard sections"><a v-if="dashboard.rowCount" href="#trends">Trends</a><a v-if="dashboard.rowCount" href="#services">Services</a><a href="#quality">Data quality</a></nav>
      <span class="snapshot">Reporting snapshot</span>
    </div>
  </header>
  <main class="shell" id="main">
    <section class="intro" aria-labelledby="title">
      <div><h1 id="title">Service Operations Dashboard</h1><p>Review usage, failures, and spending to decide where to investigate first.</p></div>
      <div class="report-period"><span>Available reporting period</span><strong>{{ period(metadata?.startDate, metadata?.endDate) }}</strong><small v-if="metadata?.endDate">Latest report {{ dateLabel(metadata.endDate) }}</small></div>
    </section>

    <section v-if="metadata" class="panel filter-panel" aria-labelledby="filters-title">
      <div class="filter-heading"><h2 id="filters-title" ref="filtersHeading" tabindex="-1">Reporting filters</h2><button class="text-button" @click="reset">Reset filters</button></div>
      <form @submit.prevent="apply">
        <label>Service<select v-model="filters.service"><option value="">All services</option><option v-for="name in metadata.services" :key="name">{{ name }}</option></select></label>
        <label>Start date<input type="date" v-model="filters.startDate" :min="metadata.startDate" :max="filters.endDate || metadata.endDate" required :aria-invalid="!!dataError"></label>
        <label>End date<input type="date" v-model="filters.endDate" :min="filters.startDate || metadata.startDate" :max="metadata.endDate" required :aria-invalid="!!dataError"></label>
        <label>Service search<input type="search" v-model="filters.search" placeholder="Search by name" maxlength="100"></label>
        <button class="primary" type="submit" :disabled="!!dataError">Apply filters</button>
      </form>
      <p v-if="dataError" class="field-error" role="alert">{{ dataError }}</p>
      <p v-else-if="pendingFilters && !busy" class="filter-note" role="status">Apply filters to update the dashboard.</p>
    </section>

    <div v-if="busy" class="notice" role="status">{{ dashboard ? 'Updating the dashboard…' : 'Loading reporting data…' }}</div>
    <div v-else-if="error" class="notice error" role="alert">
      <p>{{ error }}</p><button class="primary" @click="metadata ? apply() : initialize()">Try again</button>
    </div>
    <template v-else-if="dashboard">
      <section class="kpi-grid" aria-label="Key performance indicators">
        <article v-for="card in cards" :key="card.key" class="panel kpi">
          <div class="kpi-heading"><h2>{{ card.label }}</h2><span class="kpi-icon" aria-hidden="true">{{ { requests: '⇄', errors: '%', cost: '$' }[card.key] }}</span></div>
          <strong>{{ card.value }}</strong>
          <p :class="{ 'cost-warning': card.warning }">{{ card.detail }}</p>
        </article>
      </section>

      <section v-if="!dashboard.rowCount" class="panel empty">
        <h2>No records match these filters</h2><p>Clear the service search or reset the reporting period.</p><button class="primary" @click="reset">Reset filters</button>
      </section>

      <template v-else>
        <section class="attention" :class="{ alerting: dashboard.insights.length }" aria-labelledby="attention-title">
          <span class="attention-icon" aria-hidden="true">{{ dashboard.insights.length ? '!' : 'i' }}</span>
          <div>
            <h2 id="attention-title">Operational attention</h2>
            <p v-if="dashboard.comparison" class="windows">{{ dateLabel(dashboard.comparison.recentStart) }} – {{ dateLabel(dashboard.comparison.endDate) }} compared with the preceding seven days</p>
            <template v-if="dashboard.insights.length">
              <p class="attention-title"><strong>{{ dashboard.insights[0].name }} requires attention</strong></p>
              <ul class="signals">
                <li v-for="signal in dashboard.insights[0].signals" :key="signal.metric">{{ signal.metric }} rose from <strong>{{ signalValue(signal, signal.previous) }}</strong> to <strong>{{ signalValue(signal, signal.recent) }}</strong>.</li>
              </ul>
              <p>Higher failure rates or slower responses can affect users. Check recent deployments and downstream dependencies.</p>
              <details v-if="dashboard.insights.length > 1">
                <summary>{{ dashboard.insights.length - 1 }} more {{ dashboard.insights.length === 2 ? 'service' : 'services' }} requiring attention</summary>
                <ul class="signals">
                  <li v-for="item in dashboard.insights.slice(1)" :key="item.name">
                    <button class="text-button" @click="investigate(item.name)">{{ item.name }}</button>
                    <div v-for="signal in item.signals" :key="signal.metric">{{ signal.metric }} rose from {{ signalValue(signal, signal.previous) }} to {{ signalValue(signal, signal.recent) }}.</div>
                  </li>
                </ul>
              </details>
            </template>
            <p v-else-if="dashboard.services.every(item => item.status === 'insufficient')">Insufficient data for a reliable two-window comparison. Select a longer reporting period.</p>
            <p v-else>No deterioration crossed the alert thresholds in the available comparisons.</p>
          </div>
          <button v-if="dashboard.insights.length" class="attention-button" @click="investigate(dashboard.insights[0].name)">Inspect service <span aria-hidden="true">→</span></button>
        </section>

        <section id="trends" aria-labelledby="trend-title">
          <div class="section-heading"><h2 id="trend-title">Operational trends</h2><span>{{ period(dashboard.filters.startDate, dashboard.filters.endDate) }}</span></div>
          <div class="chart-grid"><TrendChart kind="traffic" :days="dashboard.daily" :services="dashboard.services" /><TrendChart kind="latency" :days="dashboard.daily" :services="dashboard.services" /></div>
        </section>
        <ServiceTable :services="dashboard.services" @select="investigate" />
      </template>

      <details id="quality" class="panel quality">
        <summary><span><strong>Data quality</strong><small>Source-wide validation and metric coverage</small></span><span class="quality-totals">{{ count(dashboard.quality.retained) }} of {{ count(dashboard.quality.loaded) }} records retained</span></summary>
        <dl>
          <div><dt>Excluded rows</dt><dd>{{ count(dashboard.quality.excluded) }}</dd></div>
          <div><dt>Duplicates removed</dt><dd>{{ count(dashboard.quality.duplicates) }}</dd></div>
          <div><dt>Conflicting keys</dt><dd>{{ count(dashboard.quality.conflictKeys) }}</dd></div>
          <div><dt>Conflicting rows excluded</dt><dd>{{ count(dashboard.quality.conflictingRows) }}</dd></div>
          <div><dt>Missing metric values</dt><dd>{{ count(dashboard.quality.missing) }}</dd></div>
          <div><dt>Invalid metric values</dt><dd>{{ count(dashboard.quality.invalid) }}</dd></div>
          <div><dt>Negative costs excluded</dt><dd>{{ count(dashboard.quality.negativeCosts) }}</dd></div>
          <div><dt>Normalized identifiers</dt><dd>{{ count(dashboard.quality.normalizedNames) }}</dd></div>
          <div><dt>Missing service days</dt><dd>{{ count(dashboard.quality.missingServiceDays) }}</dd></div>
          <div><dt>Invalid record identifiers</dt><dd>{{ count(dashboard.quality.invalidIdentity) }}</dd></div>
        </dl>
        <p>Conflicting rows are excluded. Missing latency values stay blank. Average daily p95 summarizes reported percentiles. Calculating a combined p95 requires the underlying latency distribution.</p>
      </details>
    </template>
  </main>
  <footer class="shell footer">OpsPulse <span>Service operations reporting</span></footer>
</template>
