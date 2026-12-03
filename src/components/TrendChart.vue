<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Chart, BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Legend, Tooltip } from 'chart.js'
import { count, dateLabel, latency, rate } from '../format.js'

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Legend, Tooltip)
const props = defineProps({ days: Array, services: Array, kind: String })
const canvas = ref(null)
let chart
const colors = ['#3158d4', '#007e79', '#a34772', '#815b14', '#7345b7', '#347492', '#bf5139', '#576473']
const dash = [[], [7, 4], [2, 3], [10, 4], [4, 3], [9, 3, 2, 3], [3, 5], [12, 5]]
const line = (label, data, color, borderDash = []) => ({
  type: 'line', label, data, borderColor: color, backgroundColor: color, borderDash,
  borderWidth: 2, pointRadius: ({ dataIndex }) => data[dataIndex - 1] == null && data[dataIndex + 1] == null ? 3 : 0,
  pointHoverRadius: 4, spanGaps: false,
})

function draw() {
  chart?.destroy()
  const traffic = props.kind === 'traffic'
  const labels = props.days.map(day => dateLabel(day.date))
  const datasets = traffic ? [
    { type: 'bar', label: 'Requests', data: props.days.map(day => day.requests), backgroundColor: '#a8bafa', borderRadius: 3, yAxisID: 'volume', order: 2 },
    { ...line('Error rate', props.days.map(day => day.errorRate), '#3849a8'), yAxisID: 'rate', order: 1 },
  ] : props.services.map(({ name }, index) =>
    line(name, props.days.map(day => day.latency[name]), colors[index % colors.length], dash[index % dash.length]))
  chart = new Chart(canvas.value, {
    type: 'line', data: { labels, datasets },
    options: {
      animation: false, responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ({ dataset, raw }) =>
          dataset.label + ': ' + (traffic ? dataset.yAxisID === 'rate' ? rate(raw) : count(raw) : latency(raw)) } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 6, maxRotation: 0, color: '#526179' } },
        ...(traffic ? {
          volume: { beginAtZero: true, title: { display: true, text: 'Requests' }, grid: { color: '#e9edf4' }, ticks: { maxTicksLimit: 5 } },
          rate: { beginAtZero: true, position: 'right', title: { display: true, text: 'Error rate (%)' }, grid: { drawOnChartArea: false }, ticks: { maxTicksLimit: 5 } },
        } : { y: { beginAtZero: true, title: { display: true, text: 'Latency (ms)' }, grid: { color: '#e9edf4' }, ticks: { maxTicksLimit: 5 } } }),
      },
    },
  })
}
onMounted(draw)
watch(() => [props.days, props.services], draw)
onBeforeUnmount(() => chart?.destroy())
</script>

<template>
  <article class="panel chart-panel">
    <h3>{{ kind === 'traffic' ? 'Request and error trends' : 'Service latency trends' }}</h3>
    <p>{{ kind === 'traffic' ? 'Daily requests and weighted error rate' : 'Reported daily p95, averaged across available regions' }}</p>
    <div class="canvas-wrap">
      <canvas ref="canvas" role="img" :aria-label="kind === 'traffic' ? 'Daily request volume and weighted error rate' : 'Reported p95 latency by service and day'"></canvas>
    </div>
    <ul class="legend" v-if="kind === 'traffic'">
      <li><i class="legend-bar"></i>Requests</li><li><i style="--series:#3849a8"></i>Error rate</li>
    </ul>
    <ul class="legend" v-else>
      <li v-for="({ name }, index) in services" :key="name"><i :class="{ dashed: index > 0 }" :style="{ '--series': colors[index % colors.length] }"></i>{{ name }}</li>
    </ul>
    <details class="chart-data">
      <summary>View daily values</summary>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Daily values">
        <table>
          <thead><tr><th scope="col">Date</th><template v-if="kind === 'traffic'"><th scope="col">Requests</th><th scope="col">Error rate</th></template><template v-else><th v-for="service in services" :key="service.name" scope="col">{{ service.name }}</th></template></tr></thead>
          <tbody><tr v-for="day in days" :key="day.date"><th scope="row">{{ dateLabel(day.date) }}</th><template v-if="kind === 'traffic'"><td>{{ count(day.requests) }}</td><td>{{ rate(day.errorRate) }}</td></template><template v-else><td v-for="service in services" :key="service.name">{{ latency(day.latency[service.name]) }}</td></template></tr></tbody>
        </table>
      </div>
    </details>
  </article>
</template>
