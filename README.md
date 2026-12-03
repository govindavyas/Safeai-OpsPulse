# OpsPulse

OpsPulse is a morning briefing for a service operations lead. It shows how much traffic the platform handled, how often requests failed, what it cost to operate, and which service warrants investigation. It uses a fixed reporting snapshot dated October 1–30, 2026.

![OpsPulse dashboard showing October traffic, KPIs, service trends, and the search deterioration alert](docs/dashboard.png)

## Run locally

Use Node.js 20.19+ within the 20.x line or Node.js 22.12+.

```sh
npm ci && npm start
```

Open [http://localhost:3000](http://localhost:3000). Startup builds Vue with Vite and serves the production frontend and API from Express on the same origin. The original [assessment dataset](https://hiring.safeai.global/datasets/service-usage.json) is bundled under `data/`. Startup reads it locally once.

- `npm run dev` serves Vue through Vite middleware and the Express API on the same port.
- `npm test` runs deterministic Node.js tests for normalization, conflicting records, weighted rates, date and service filters, latency gaps, comparison windows, empty data, and query validation.
- `npm run build` builds the production frontend.

## Dashboard

The service dropdown, inclusive date range, and case-insensitive service search apply together. Use **Apply filters** to update the KPIs, comparison, Chart.js trends, and sortable service table. Select a service in the table or attention panel to drill down. Chart values are also available as tables. The data quality disclosure shows source-wide counts.

| KPI | Calculation | Operational use |
| --- | --- | --- |
| Total requests | Sum of valid request counts | Measure demand and contextualize failures and spending |
| Error rate | Sum of valid paired errors divided by the corresponding request volume | Estimate the fraction of measured traffic that failed without overweighting low-volume days |
| Total operational cost | Sum of valid nonnegative USD costs | Track observed spend and flag incomplete cost coverage |

A missing total or zero error-rate denominator displays as unavailable. The service table sums individually valid error counts. The rate uses only valid pairs, so its numerator can differ from the errors column if a request count is missing.

### Attention rules

Each service is evaluated on two seven-calendar-day windows ending on the selected end date. Both windows honor the selected start date. Error comparisons require at least five days with positive paired traffic and 1,000 paired requests per window. An error signal requires an increase of at least 0.2 percentage points and at least 50% relative to baseline. A zero baseline uses the absolute threshold.

Latency comparisons require at least five days with latency reports per window and a positive baseline. Each service-day averages available regional p95 observations, then the comparison averages days equally. An increase of at least 30% triggers a signal. Chart gaps mark missing values. Regional averaging and equal day weighting summarize the reported percentiles. A combined percentile requires the underlying latency distribution.

A service can alert on either eligible metric. Without an alert, both metrics must be comparable for **No deterioration detected**. Ranking adds the error increase divided by 0.2 percentage points and the relative latency rise divided by 30%, using only triggered signals. Ties favor higher weighted error rate. The thresholds are investigation heuristics. They establish neither an SLA nor a root cause.

## Source quality

The source contains 241 rows across eight normalized services and four regions. Validation retains 238 rows.

- One exact duplicate for `payments-api` on October 12 was removed.
- Two rows conflict for `payments-api` on October 19 in `ap-south-1` after lowercasing one service identifier. Both were excluded. The unusually large row has no evidence sufficient to reassign it.
- Two original p95 values are null, for `media-resize` on October 5 and `auth-api` on October 15. Valid traffic and cost from those rows remain included.
- One `search` cost is negative (−$130.28 on October 9). Its meaning is unknown, so the cost is omitted and the row’s other metrics are retained.
- The validated snapshot has two missing service-days. Coverage assumes every service appears every reporting day.

Validation trims and lowercases identifiers, checks real calendar dates, requires finite nonnegative numbers, requires integer counts, and drops error counts greater than requests. Equal metric records for the same normalized identity count once. Conflicting metric variants are excluded together. Metric issue counts describe retained rows.

## API

| Endpoint | Result |
| --- | --- |
| `GET /api/health` | Process health |
| `GET /api/services` | Service names and available date boundaries |
| `GET /api/dashboard` | KPIs, daily trends, ranked services, insights, applied filters, source quality and comparison windows |

The dashboard accepts optional `service`, `startDate`, `endDate`, and `search` parameters. Dates use `YYYY-MM-DD`. Invalid filters return HTTP 400 with an error message. A valid filter that matches no records returns HTTP 200 with unavailable totals and an empty service list.

## Scope and next improvement

All four stretch features are implemented: inclusive date filters, service search, deterioration detection, and data-handling tests. The snapshot supports single-process, in-memory analysis and has no live ingestion. A future iteration could ingest mergeable latency histograms by service and region, enabling true aggregate p95 values and more reliable latency comparisons.
