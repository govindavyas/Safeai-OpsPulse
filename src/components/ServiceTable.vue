<script setup>
import { computed, ref } from 'vue'
import { count, latency, money, rate } from '../format.js'

const props = defineProps({ services: Array })
defineEmits(['select'])
const columns = [
  ['name', 'Service'], ['regions', 'Regions'], ['requests', 'Requests'], ['errors', 'Errors'],
  ['errorRate', 'Error rate'], ['latency', 'Avg. daily p95'], ['cost', 'Cost'], ['score', 'Attention'],
]
const labels = { deteriorating: 'Deteriorating', stable: 'No deterioration detected', insufficient: 'Insufficient data' }
const sort = ref({ key: 'score', direction: 'descending' })
const rows = computed(() => {
  const { key, direction } = sort.value
  const order = direction === 'ascending' ? 1 : -1
  return [...props.services].sort((a, b) => {
    const left = a[key]
    const right = b[key]
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    return order * (typeof left === 'number' ? left - right : String(left).localeCompare(String(right)))
  })
})
function setSort(key) {
  const direction = sort.value.key === key && sort.value.direction === 'descending' || ['name', 'regions'].includes(key) && sort.value.key !== key ? 'ascending' : 'descending'
  sort.value = { key, direction }
}
</script>

<template>
  <section class="panel performance" id="services" aria-labelledby="services-title">
    <div class="panel-heading"><h2 id="services-title">Service performance</h2><span>{{ services.length }} {{ services.length === 1 ? 'service' : 'services' }}</span></div>
    <div class="table-scroll" tabindex="0" role="region" aria-label="Service performance table">
      <table>
        <thead><tr><th v-for="[key, label] in columns" :key="key" scope="col" :aria-sort="sort.key === key ? sort.direction : undefined"><button @click="setSort(key)">{{ label }} <span aria-hidden="true">{{ sort.key === key ? (sort.direction === 'ascending' ? '↑' : '↓') : '↕' }}</span></button></th></tr></thead>
        <tbody>
          <tr v-for="service in rows" :key="service.name">
            <th scope="row"><button class="text-button" @click="$emit('select', service.name)">{{ service.name }}</button></th>
            <td>{{ service.regions.join(', ') }}</td><td>{{ count(service.requests) }}</td><td>{{ count(service.errors) }}</td>
            <td>{{ rate(service.errorRate) }}</td><td>{{ latency(service.latency) }}</td><td>{{ money(service.cost) }}</td>
            <td><span class="status" :class="service.status">{{ labels[service.status] }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
