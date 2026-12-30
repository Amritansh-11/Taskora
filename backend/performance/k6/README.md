# Taskora Phase 4 — k6 Performance & Load Testing Suite

Read-only Grafana **k6** suite for establishing Taskora backend latency, throughput, cache, and stability baselines without mutating user data or weakening security controls.

> Located separately from Jest integration tests (`backend/tests/`). Does not modify `docker-compose.yml`, `.env`, auth, or rate-limit policies.

---

## 1. Prerequisites & k6 Installation

Verified locally with **`k6 v2.2.0`**. Check whether `k6` is installed:

```powershell
k6 version
```

If `k6` is not installed:
- **Windows (winget):** `winget install GrafanaLabs.k6 --source winget`
- **Windows (Chocolatey):** `choco install k6`
- **macOS (Homebrew):** `brew install k6`
- **Linux (Debian/Ubuntu):** follow the official [Grafana k6 installation guide](https://grafana.com/docs/k6/latest/set-up/install-k6/).

---

## 2. Files

- `scenarios.js` — Scenario profiles (`smoke`, `load`, `stress`, `spike`, `soak`, `cache-compare`) and production target guardrails.
- `config.js` — Environment parsing, configurable baseline thresholds, custom counters/trends (`p50`/`p90`/`p95`/`p99`), and sanitized `handleSummary` reporting (never logs tokens or headers).
- `health.js` — Lightweight baseline against `GET /health`.
- `api-load.js` — Weighted read-only mix across authenticated & project-scoped endpoints + `cache-compare` mode.
- `../reports/report-template.md` — Markdown template for documenting actual benchmark runs.

---

## 3. Discovered Safe Read-Only Endpoints

All paths and payload assertions are derived directly from `backend/src/app.ts`, `backend/src/routes/*.ts`, and controllers:

| Endpoint | Cache Behavior | Notes |
|---|---|---|
| `GET /health` | Uncached | Returns `{ ok: true, env, time }`; passes through `globalLimiter`. |
| `GET /api/auth/me` | Uncached | Bearer token required; queries `User.findById`. |
| `GET /api/projects?page=1&limit=20` | L1 (30s) + L2 Redis | Cached via `cacheService.getOrSetScoped` when `search` is omitted. |
| `GET /api/projects/invitations/pending` | Uncached | Queries pending `Invitation` records for caller email/id. |
| `GET /api/notifications?limit=30` | Uncached | Parallel `Notification.find` + `countDocuments`. |
| `GET /api/search?q=task` | Uncached | Scoped regex search across member projects (max 200) and tasks. |
| `GET /api/projects/:projectId` | Uncached | Requires `PROJECT_ID`. Runs `Project.findById` in `requireProjectRole` and again in `getProjectById`. |
| `GET /api/projects/:projectId/tasks?page=1&limit=25` | L1 (15s) + L2 Redis | Requires `PROJECT_ID`. `requireProjectRole` still queries MongoDB before cache lookup. |
| `GET /api/projects/:projectId/sprints` | L1 (30s) + L2 Redis | Requires `PROJECT_ID`. `requireProjectRole` still queries MongoDB before cache lookup. |
| `GET /api/projects/:projectId/activity?limit=30` | L1 (15s) + L2 Redis | Requires `PROJECT_ID`. Cached on first page (without `cursor`) after RBAC DB lookup. |

---

## 4. Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `BASE_URL` | `http://localhost:4000` | Target backend origin (no trailing slash needed). |
| `SCENARIO` | `smoke` (`health.js`) / `load` (`api-load.js`) | One of `smoke`, `load`, `stress`, `spike`, `soak`, `cache-compare`. |
| `ACCESS_TOKEN` | _(empty)_ | Bearer JWT access token for read-only `/api/*` requests. **Never commit or echo.** |
| `PROJECT_ID` | _(empty)_ | Optional 24-hex ObjectId for project-scoped GETs (`tasks`, `sprints`, `activity`, detail). |
| `ALLOW_PUBLIC_ONLY` | `false` | Set `true` in `api-load.js` only if intentionally running without `ACCESS_TOKEN` (`/health` only). |
| `ALLOW_PRODUCTION_LOAD_TESTS` | `false` | Required (`true`) for any non-local/production target (`smoke` / clamped mode only). |
| `K6_ENABLE_THRESHOLDS` | `true` (`false` in `stress`/`spike`) | Set `false` for pure baseline collection without threshold exit failures. |
| `K6_P95_THRESHOLD_MS` | `2000` | Configurable `p(95)` threshold in milliseconds. |
| `K6_ERROR_RATE_THRESHOLD` | `0.05` | Configurable max `http_req_failed` rate (`0.05` = 5%). |
| `K6_SUMMARY_OUT` | _(empty)_ | Optional file path to write sanitized JSON summary (e.g., `performance/reports/latest-smoke.json`). |
| `K6_CACHE_PROBE_LIMIT` | `19` | Distinct `limit` param for `cache-compare` cold-vs-warm probing (`1..50`). |

Scenario sizing variables (`K6_SMOKE_VUS`, `K6_SMOKE_DURATION`, `K6_LOAD_VUS`, `K6_LOAD_RAMP_UP`, `K6_LOAD_HOLD`, `K6_STRESS_STAGE1_VUS`..`3`, `K6_SPIKE_PEAK_VUS`, `K6_SOAK_VUS`, `K6_SOAK_DURATION`, `K6_CACHE_ITERATIONS`) are defined in `scenarios.js`.

---

## 5. Commands to Run Each Scenario

Run from `sync-main/backend`:

### A. Smoke Test (local)
```powershell
k6 run -e SCENARIO=smoke performance/k6/health.js
k6 run -e SCENARIO=smoke -e ACCESS_TOKEN=$env:ACCESS_TOKEN -e PROJECT_ID=$env:PROJECT_ID performance/k6/api-load.js
```

### B. Load Test (local)
```powershell
k6 run -e SCENARIO=load -e K6_LOAD_VUS=10 -e K6_LOAD_HOLD=30s -e ACCESS_TOKEN=$env:ACCESS_TOKEN -e PROJECT_ID=$env:PROJECT_ID performance/k6/api-load.js
```

### C. Stress Test (local ONLY — blocked against production)
```powershell
k6 run -e SCENARIO=stress -e ACCESS_TOKEN=$env:ACCESS_TOKEN -e PROJECT_ID=$env:PROJECT_ID performance/k6/api-load.js
```

### D. Spike Test (local ONLY — blocked against production)
```powershell
k6 run -e SCENARIO=spike -e ACCESS_TOKEN=$env:ACCESS_TOKEN -e PROJECT_ID=$env:PROJECT_ID performance/k6/api-load.js
```

### E. Soak Test (local ONLY — blocked against production)
```powershell
k6 run -e SCENARIO=soak -e K6_SOAK_VUS=8 -e K6_SOAK_DURATION=10m -e ACCESS_TOKEN=$env:ACCESS_TOKEN -e PROJECT_ID=$env:PROJECT_ID performance/k6/api-load.js
```

### F. Cold vs. Warm Cache Comparison (local)
Use a fresh `K6_CACHE_PROBE_LIMIT` (`1..50`) or wait >30s so the cold sample (`iteration 0`) triggers MongoDB + cache fill and iterations `1..N` hit L1/L2 cache:
```powershell
k6 run -e SCENARIO=cache-compare -e K6_CACHE_ITERATIONS=25 -e K6_CACHE_PROBE_LIMIT=18 -e ACCESS_TOKEN=$env:ACCESS_TOKEN -e PROJECT_ID=$env:PROJECT_ID performance/k6/api-load.js
```

---

## 6. Cache & Rate-Limit Observability Notes

1. **No Public Redis/Cache Metrics Endpoint (Intentional Security Design):**
   - `cacheService` tracks internal `memoryHits`, `redisHits`, `misses`, `redisErrors`, and `invalidations`, but Taskora intentionally does not expose internal cache metrics, Redis connection diagnostics, or cache keys over HTTP.
   - Because of this limitation, HTTP load tests observe cache impact indirectly via latency delta (`cold_cache_duration` vs `warm_cache_duration`) rather than HTTP `X-Cache` hit/miss headers.
2. **Global Rate Limiting (`RATE_LIMIT_GLOBAL_MAX`):**
   - `globalLimiter` applies across all routes (including `/health`) with a production default of **300 requests per 15 minutes per IP**.
   - High-volume local `load` / `stress` / `spike` / `soak` runs from a single loopback IP will legitimately receive HTTP `429 RATE_LIMITED` once 300 requests are reached (tracked via `rate_limited_responses` in k6 output). For dedicated local capacity stress tests only, raise `RATE_LIMIT_GLOBAL_MAX` on your temporary local server — never modify production rate limits.
3. **RBAC Lookup Cost on Project-Scoped Cached Routes:**
   - `requireProjectRole('viewer')` queries `Project.findById(rawId).select('name owner members status').lean()` on every project-scoped request before `listTasks`, `listSprints`, or `listActivity` checks L1/L2 cache. Under concurrency, that uncached RBAC query dominates floor latency on cached project endpoints.

---

## 7. Production Safety Rules

- Targets matching `taskora-backend-uaw6.onrender.com`, `taskora-x98k.vercel.app`, or any non-loopback hostname trigger safety guards before any HTTP request executes:
  - `stress`, `spike`, and `soak` are **unconditionally rejected** on non-local targets.
  - Non-local runs require explicit `-e ALLOW_PRODUCTION_LOAD_TESTS=true`.
  - Even with confirmation, production runs are **automatically clamped to a 1-VU conservative smoke profile** (`max 10s`, `~1 req/s`) to protect MongoDB Atlas, Upstash Redis, Render CPU/RAM, and rate-limit buckets.
- **Local vs. Production Comparison:** Local numbers (loopback network, local/in-memory DB, no Render cold start or Atlas/Upstash WAN latency) must never be extrapolated directly to production SLOs.
