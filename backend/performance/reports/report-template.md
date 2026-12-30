# Taskora Performance Test Report

> Fill this template using actual `k6` stdout output or sanitized JSON exported via `K6_SUMMARY_OUT`.
> Do **not** paste JWTs, cookies, `REDIS_URL`, `MONGO_URI`, API keys, or authorization headers.

## 1. Test Environment

| Field | Value |
|---|---|
| **Date / Time (UTC)** | `<YYYY-MM-DD HH:MM UTC>` |
| **Target Environment** | `<Local Docker / Ephemeral Local / Production (Smoke-Clamped)>` |
| **Target Host** | `<localhost:4000 / etc.>` |
| **Backend Commit / Branch** | `<git rev-parse --short HEAD>` |
| **Node.js Version** | `<node -v>` |
| **k6 Version** | `<k6 version>` |
| **MongoDB Backend** | `<Local MongoDB / Atlas M0 / mongodb-memory-server>` |
| **Redis Cache / Limiter** | `<Enabled (Upstash / Local) / Disabled (L1 node-cache fallback)>` |

### Hardware & Environment Limitations

- `<Describe CPU cores, RAM, local machine load, network RTT to Atlas/Upstash, and free-tier sleep/burst limits.>`
- **Local vs. Production Note:** Local benchmarks (loopback RTT, local MongoDB or in-memory Mongo, L1-only or local Redis) are **not directly comparable** to Render + MongoDB Atlas + Upstash Redis production traffic due to network round-trip latency, free-tier CPU/RAM throttling, connection pool contention, and external TLS handshakes.

---

## 2. Scenario Configuration

| Parameter | Value |
|---|---|
| **Script** | `<performance/k6/health.js | performance/k6/api-load.js>` |
| **Scenario** | `<smoke | load | stress | spike | soak | cache-compare>` |
| **Virtual Users (VUs)** | `<e.g. 1 / 1 -> 10 -> 0>` |
| **Test Duration** | `<e.g. 15s / 55s>` |
| **Authenticated Endpoints Included** | `<Yes (read-only GETs) / No (/health only)>` |
| **Project-Scoped Endpoints Included** | `<Yes / No>` |

---

## 3. Collected Metrics

| Metric | Value |
|---|---|
| **Total Requests (`http_reqs`)** | `<count>` |
| **Throughput (`http_reqs` rate)** | `<req/s>` |
| **Successful Requests (`successful_requests`)** | `<count>` |
| **Failed Requests (`failed_requests`)** | `<count>` |
| **HTTP Error Rate (`http_req_failed`)** | `<%>` |
| **Rate-Limited Responses (`429`)** | `<count>` |
| **Timeout Errors (`timeout_errors`)** | `<count>` |
| **Checks Passed / Failed (`checks`)** | `<passes> / <fails>` |

### Latency Distribution (`http_req_duration`)

| Percentile / Stat | Latency (ms) |
|---|---|
| **Average (`avg`)** | `<ms>` |
| **p50 (`med`)** | `<ms>` |
| **p90 (`p(90)`)** | `<ms>` |
| **p95 (`p(95)`)** | `<ms>` |
| **p99 (`p(99)`)** | `<ms>` |
| **Maximum (`max`)** | `<ms>` |

### Cold vs. Warm Cache Comparison (if measured)

| Phase | Sample Count | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
|---|---|---|---|---|---|---|
| **Cold Cache (`cold_cache_duration`)** | `<n>` | `<ms>` | `<ms>` | `<ms>` | `<ms>` | `<ms>` |
| **Warm Cache (`warm_cache_duration`)** | `<n>` | `<ms>` | `<ms>` | `<ms>` | `<ms>` | `<ms>` |

*(Note: Taskora does not expose public cache hit/miss HTTP headers or a Redis diagnostics endpoint for security. Cold vs. warm behavior is inferred from request latency across identical queries inside the 15s/30s cache TTL windows.)*

---

## 4. Observed Bottlenecks & Behavior

- `<List endpoints showing elevated latency, CPU saturation, MongoDB query overhead, or 429 rate-limit thresholds hit during stress/spike runs.>`
- `<Note whether 429s originated from globalLimiter (default 300 req / 15 min per IP) or downstream infrastructure limits.>`

---

## 5. Evidence-Backed Recommendations

1. **`<Recommendation title>`**
   - **Evidence:** `<Cite exact metric / route code path observed>`
   - **Expected Impact:** `<Expected latency / DB query reduction>`
   - **Risk / Tradeoff:** `<Cache consistency or complexity notes>`
