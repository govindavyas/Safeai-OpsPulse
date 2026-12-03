import express from 'express'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { normalizeData } from './data.js'
import { buildDashboard, parseFilters } from './analytics.js'

const dataset = normalizeData(JSON.parse(await readFile(new URL('../data/service-usage.json', import.meta.url), 'utf8')))
const app = express()
app.disable('x-powered-by')
app.get('/api/health', (_request, response) => response.json({ status: 'ok' }))
app.get('/api/services', (_request, response) => {
  const { services, startDate, endDate } = dataset
  response.json({ services, startDate, endDate })
})
app.get('/api/dashboard', (request, response) => {
  let filters
  try {
    filters = parseFilters(request.query, dataset)
  } catch (error) {
    return response.status(400).json({ error: error.message })
  }
  response.json(buildDashboard(dataset, filters))
})
app.use('/api', (_request, response) => response.status(404).json({ error: 'API endpoint not found.' }))

if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true } })
  app.use(vite.middlewares)
} else {
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
}

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? 'localhost'
app.listen(port, host, () => console.log(`OpsPulse listening on ${host}:${port}`))
