# Taskora

**A full-stack collaborative project management platform combining secure authentication, project management, Kanban workflows, real-time video meetings, and collaborative whiteboarding.**

[![Live App](https://img.shields.io/badge/Live_Demo-taskora--bdzy.vercel.app-111111?style=flat-square&logo=vercel&logoColor=white)](https://taskora-bdzy.vercel.app)
[![GitHub](https://img.shields.io/badge/GitHub-Amritansh--11%2FTaskora-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/Amritansh-11/Taskora)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-Upstash_%2B_Lua-DC382D?style=flat-square&logo=redis&logoColor=white)](https://redis.io/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socket.io&logoColor=white)](https://socket.io/)

**[Live Application](https://taskora-bdzy.vercel.app)** · **[GitHub Repository](https://github.com/Amritansh-11/Taskora)** · **[Architecture](#architecture-overview)** · **[Local Setup](#local-installation-and-setup)** · **[Engineering Highlights](#engineering-highlights)**

---

## Product Showcase

<table>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/images/login.png" alt="Taskora Landing and Authentication Entry" width="100%" />
      <br />
      <strong>1. Secure Login</strong> — Authentication and workspace entry
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/dashboard.png" alt="Taskora Workspace Dashboard" width="100%" />
      <br />
      <strong>2. Dashboard</strong> — Project and team overview
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/kanban-board.png" alt="Taskora Kanban Board" width="100%" />
      <br />
      <strong>3. Kanban Board</strong> — Visual task management and workflow tracking
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/video-call.png" alt="Taskora Real-Time Video Calling" width="100%" />
      <br />
      <strong>4. Video Collaboration</strong> — Real-time team meetings
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/images/collaborative-whiteboard.png" alt="Taskora Collaborative Excalidraw Whiteboard" width="100%" />
      <br />
      <strong>5. Collaborative Whiteboard</strong> — Interactive visual teamwork
    </td>
  </tr>
</table>

---

## Key Features

- **Authentication & Workspace**
  - Email/password login and registration with `bcryptjs` hashing (`12` rounds) and Zod request validation.
  - Short-lived in-memory JWT access tokens (`15m`) paired with `HttpOnly` rotating refresh cookies (`30d`) and isolated JWT password resets.
  - Persistent project email invitations (`Resend` / `SMTP` / console fallback) with in-app pending dashboard retrieval and accept/decline flows.
  - Centralized project-scoped role-based access control (`viewer`, `member`, `admin`, and owner-protected deletion).

- **Project & Task Management**
  - Project lifecycle management (create, edit, archive, paginated lists, member management, cascading owner delete).
  - Drag-and-drop Kanban board (`todo`, `in_progress`, `review`, `completed`), priority badges, bulk task operations, sprint filtering, and monthly calendar view.
  - One-level threaded task comments with server-validated `@mentions` and cursor-paginated project activity feeds.

- **Real-Time Collaboration**
  - Authenticated `Socket.IO` rooms for instant Kanban task synchronization, notifications, comment updates, and disconnect-safe task edit-presence badges.
  - Integrated per-task group video calls powered by **LiveKit Cloud**, with live `"N in call"` presence counts and 5-minute debounced `call_started` notifications.
  - Persistent per-project collaborative **Excalidraw** whiteboard synchronized via `Socket.IO` with live teammate cursors, deterministic merge reconciliation, and server-side image element rejection.

- **Backend & Infrastructure**
  - MongoDB persistence across 11 Mongoose models with compound/TTL indexes and non-destructive production index initialization.
  - Two-tier L1 (`NodeCache`) + optional L2 (Upstash Redis) caching and an atomic Redis Lua `EVAL` distributed rate limiter (`RedisRateLimitStore`).
  - Memory-buffered multipart file uploads (`5 MB` default, MIME allowlist) backed by Cloudinary or S3-compatible storage (Cloudflare R2 / local Silo), with authenticated stream downloads.
  - Optimistic concurrency control (`version` + `expectedVersion`), `14` Jest integration suites (`73` tests), and a production-guarded Grafana **k6** load-testing suite.

---

## Technology Stack

| Layer | Technologies (Verified Manifests) |
|---|---|
| **Frontend** | Next.js `^16.0.0` (App Router), React `^19.0.0`, TypeScript `^5.7.3`, Tailwind CSS `^3.4.17`, Radix UI / Shadcn UI, Zustand `^5.0.2`, React Hook Form `^7.54.2`, Zod `^3.24.1`, `motion`, `cmdk`, `sonner` |
| **Whiteboard & Video** | `@excalidraw/excalidraw` `^0.18.1` (`ssr: false`), `livekit-client` `^2.26.3`, `@livekit/components-react` `^2.9.26`, `livekit-server-sdk` `^2.21.0` |
| **Backend** | Node.js `>=18`, Express `^4.21.1`, TypeScript `^5.6.3`, Pino logger, Helmet `^8.0.0`, CORS, Zod `^3.23.8`, OpenAPI/Swagger (`@asteasolutions/zod-to-openapi`) |
| **Database** | MongoDB, Mongoose `^8.8.2` |
| **Auth & Security** | `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3`, `cookie-parser`, `xss` |
| **Real-Time** | Socket.IO `^4.8.1` & `socket.io-client` `^4.8.1` |
| **Caching & Rate Limiting** | `node-cache` `^5.1.2` (L1), `ioredis` `^5.4.1` / Upstash Redis (optional L2), `express-rate-limit` `^7.4.1` + custom Lua `RedisRateLimitStore` |
| **Storage & Email** | Cloudinary `^2.5.1`, AWS SDK S3 `^3.694.0` (R2 / local Silo), Resend `^4.0.1`, Nodemailer `^6.9.16` |
| **Testing & Performance** | Jest `^29.7.0`, Supertest `^7.0.0`, `mongodb-memory-server` `^10.1.2`, Node `--test`, Grafana k6 |
| **Deployment & DevOps** | Vercel (Frontend), Render (`render.yaml` Backend), Docker Compose (local MongoDB, Silo S3, Mailpit) |

---

## Architecture Overview

```mermaid
flowchart TB
  Client["Next.js 16 Client<br/>(App Router + Zustand + Excalidraw + LiveKit + Socket.IO)"]

  subgraph Server["Express 4 API + Socket.IO Server (Node.js / Render)"]
    RL["RedisRateLimitStore<br/>(Lua EVAL + Bounded Fallback)"]
    Auth["JWT Auth + Project RBAC<br/>(requireAuth / requireProjectRole)"]
    API["Zod Validation -> Controllers -> Services"]
    L1["L1 NodeCache<br/>(LRU, max 1000 keys)"]
    WS["Socket.IO Server<br/>(user / project / whiteboard rooms)"]
  end

  Mongo[("MongoDB / Atlas<br/>Source of Truth (11 Models)")]
  Redis[("Upstash Redis (Optional)<br/>L2 Cache + Rate-Limit Counters")]
  Storage["Cloudinary / S3 (R2 or Local Silo)<br/>File Attachments"]
  Email["Resend / SMTP (Mailpit) / Console<br/>Transactional Email"]
  LiveKit["LiveKit Cloud (Optional)<br/>Per-Task Video Rooms"]

  Client -->|"HTTPS REST + HttpOnly Cookie"| RL
  Client <-->|"WebSocket / Polling + JWT"| WS
  RL -->|"INCR/PTTL/PEXPIRE"| Redis
  RL --> Auth --> API
  API --> L1
  L1 -.->|"Miss -> L2 (when ready)"| Redis
  L1 -.->|"Miss -> Query"| Mongo
  API --> Mongo
  API -->|"Upload / Stream / Signed URL"| Storage
  API -.->|"Best-effort reset & invites"| Email
  API -.->|"Room token grants"| LiveKit
  WS --> Mongo
```

- **Request Lifecycle:** Requests pass through global and route-scoped rate limiters (`RedisRateLimitStore`), JWT verification, `requireProjectRole`, and Zod validation before reaching services and MongoDB.
- **Graceful Degradation:** MongoDB remains the source of truth. If `REDIS_URL` is unset or Redis is unreachable, `cacheService` and `RedisRateLimitStore` fall back seamlessly to L1 `NodeCache` and bounded in-memory rate-limit counters.

<details>
<summary>Verified API resource groups and Swagger / OpenAPI notes</summary>

- **Swagger UI:** `http://localhost:4000/docs` (`GET /docs.json` for OpenAPI spec)
- **API Envelope:** `{ "success": true, "data": ..., "meta"?: ... }` and `{ "success": false, "error": { "code", "message", "details"? } }`

| Group | Base Path | Auth / RBAC | Endpoints |
|---|---|---|---|
| **Health & Docs** | `/health`, `/docs`, `/docs.json` | Public | `GET /health`, `GET /docs`, `GET /docs.json` |
| **Auth** | `/api/auth` | Public (`GET /me` Bearer) | `POST /register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`; `GET /me` |
| **Projects** | `/api/projects` | Bearer + `requireProjectRole` | `GET/POST /`, `GET/PATCH/DELETE /:projectId`, `GET /:projectId/activity`, `PATCH/DELETE /:projectId/members/:userId` |
| **Invitations** | `/api/projects` | Bearer (`admin` / invitee) | `POST /:projectId/invites`, `GET /invitations/pending`, `POST /accept-invite`, `POST /invitations/:invitationId/accept\|decline` |
| **Tasks** | `/api/projects/:projectId/tasks` | Bearer + `viewer`/`member`/`admin` | `GET/POST /`, `GET/PATCH/DELETE /:taskId`, `POST /bulk-update`, `POST /bulk-delete` |
| **Comments** | `/api/projects/:projectId/tasks/:taskId/comments` | Bearer + `viewer`/`member`/author+`admin` | `GET /`, `POST /`, `DELETE /:commentId` |
| **Sprints** | `/api/projects/:projectId/sprints` | Bearer + `viewer`/`member` | `GET /`, `POST /` |
| **Files** | `/api/projects/:projectId/files` | Bearer + `viewer`/`member` | `GET /`, `POST /`, `GET /:fileId/download`, `DELETE /:fileId` |
| **Video Calls** | `/api/tasks` | Bearer + Project membership | `POST /:taskId/call/token` |
| **Search** | `/api/search` | Bearer (member projects) | `GET /?q=...` |
| **Notifications** | `/api/notifications` | Bearer | `GET /`, `POST /mark-read` |

> Note: Express serves all groups above, while `backend/src/docs/openapi.ts` currently documents Auth, core Projects, Tasks, Files, and Notifications (`/sprints`, `/comments`, `/search`, `/tasks/:taskId/call/token`, and pending/ID invite routes are not yet registered in `openapi.ts`).

</details>

---

## Local Installation and Setup

> `backend/` and `frontend/` are standalone `pnpm` packages with separate lockfiles (there is no root `package.json`).

### Prerequisites

- **Node.js `>= 18`** (verified locally on `v22.14.0`)
- **pnpm** (`corepack enable` or standalone)
- **Docker Desktop** (for local MongoDB 7, Silo S3 storage, and Mailpit SMTP)

### 1. Clone & Start Local Docker Infrastructure

```bash
git clone https://github.com/Amritansh-11/Taskora.git
cd Taskora
docker compose up -d
```

### 2. Configure and Start the Backend

**macOS / Linux / Git Bash:**
```bash
cd backend
cp .env.example .env
pnpm install
pnpm run dev
```

**Windows PowerShell:**
```powershell
Set-Location backend
Copy-Item .env.example .env
pnpm install
pnpm run dev
```

### 3. Configure and Start the Frontend

Open a second terminal in the repository root:

**macOS / Linux / Git Bash:**
```bash
cd frontend
cp .env.example .env.local
pnpm install
pnpm run dev
```

**Windows PowerShell:**
```powershell
Set-Location frontend
Copy-Item .env.example .env.local
pnpm install
pnpm run dev
```

### Local Verification URLs

- **App:** `http://localhost:3000`
- **API Health:** `http://localhost:4000/health`
- **Swagger UI:** `http://localhost:4000/docs`
- **Mailpit Inbox:** `http://localhost:8025` | **Silo S3 UI:** `http://localhost:9001` | **mongo-express:** `http://localhost:8081`

*(Note: `docker-compose.yml` does not include a Redis container; local dev runs with `REDIS_URL` blank on L1 `NodeCache` + `BoundedMemoryRateLimitStore`, or against an external Redis URI.)*

---

## Environment Variables

Startup validation runs via Zod in [backend/src/config/env.ts](backend/src/config/env.ts). **Never commit `.env` files or secrets.**

### Core Required Variables

| File | Variable | Purpose | Placeholder / Local Value |
|---|---|---|---|
| `backend/.env` | `MONGO_URI` | MongoDB connection string | `mongodb://localhost:27017/sync` |
| `backend/.env` | `JWT_ACCESS_SECRET` | Access token key (`>=16` chars) | `<random-base64-secret>` |
| `backend/.env` | `JWT_REFRESH_SECRET` | Refresh token key (`>=16` chars) | `<random-base64-secret>` |
| `backend/.env` | `JWT_RESET_SECRET` | Password reset token key (`>=16` chars) | `<random-base64-secret>` |
| `backend/.env` | `JWT_INVITE_SECRET` | Invite token key (`>=16` chars) | `<random-base64-secret>` |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | Backend base URL (no trailing slash) | `http://localhost:4000` |

<details>
<summary>Complete reference: all optional, provider, cookie, cache, rate-limit, and frontend env variables</summary>

#### Backend Server, Cookies & Indexes (`backend/.env`)

| Variable | Purpose | Default (`env.ts`) | Notes / Example |
|---|---|---|---|
| `NODE_ENV` | `development`, `production`, or `test` | `development` | `development` |
| `PORT` | Backend HTTP port | `4000` | `10000` on Render |
| `LOG_LEVEL` | Pino log level | `info` | `info` |
| `CORS_ORIGINS` | Allowed browser origins (CSV) | `http://localhost:3000,https://sync-main.vercel.app` | `http://localhost:3000` |
| `APP_URL` | Public backend URL | `http://localhost:4000` | `https://your-api.onrender.com` |
| `FRONTEND_URL` | Public frontend URL (email links) | `http://localhost:3000` | `https://your-app.vercel.app` |
| `ATLAS_MONGO_URI` | Explicit URI for `db:init-indexes` script | *(unset)* | `mongodb+srv://<user>:<pass>@<cluster>/<db>` |
| `ACCESS_TOKEN_TTL` | Access token TTL | `15m` | `15m` |
| `REFRESH_TOKEN_TTL` | Refresh token TTL | `30d` | `30d` |
| `RESET_TOKEN_TTL` | Reset link TTL | `30m` | `30m` |
| `INVITE_TOKEN_TTL` | Invitation TTL | `7d` | `7d` |
| `COOKIE_DOMAIN` | Refresh cookie domain override | *(unset)* | *(empty)* |
| `COOKIE_SECURE` | Require HTTPS for `sync_rt` cookie | `true` | `false` in `.env.example` for HTTP localhost |
| `COOKIE_PATH` | Path scope for `sync_rt` cookie | `/api/auth` | `/api/auth` |
| `COOKIE_SAMESITE` | `lax`, `strict`, or `none` | *(auto)* | Auto `none` when secure, else `lax` |

#### Storage, Email, Redis, LiveKit & Rate Limits (`backend/.env`)

| Variable | Purpose | Default (`env.ts`) | Notes / Example |
|---|---|---|---|
| `STORAGE_PROVIDER` | `cloudinary` or `s3` | `cloudinary` | `.env.example` uses `s3` (Silo) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | *(unset)* | Required for `cloudinary` |
| `CLOUDINARY_API_KEY` | Cloudinary API key | *(unset)* | Required for `cloudinary` |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | *(unset)* | Required for `cloudinary` |
| `CLOUDINARY_UPLOAD_FOLDER` | Upload folder in Cloudinary | `sync` | `sync` |
| `S3_ENDPOINT` | S3 / R2 / Silo endpoint URL | *(unset)* | `http://localhost:9000` locally |
| `S3_REGION` | S3 bucket region | `us-east-1` | `auto` for Cloudflare R2 |
| `S3_BUCKET` | Target S3 bucket | `sync` | `sync` |
| `S3_ACCESS_KEY` | S3 access key | *(unset)* | `minioadmin` for local Docker |
| `S3_SECRET_KEY` | S3 secret key | *(unset)* | `minioadmin` for local Docker |
| `S3_FORCE_PATH_STYLE` | Path-style S3 addressing | `true` | `true` |
| `S3_PUBLIC_URL_BASE` | Optional public S3 base URL | *(unset)* | `http://localhost:9000/sync` |
| `MAX_FILE_SIZE_MB` | Upload size limit in MB | `5` | `5` |
| `EMAIL_PROVIDER` | `resend`, `smtp`, or `console` | `console` | `.env.example` uses `smtp` (Mailpit) |
| `RESEND_API_KEY` | Resend API key | *(unset)* | Required in prod if `resend` |
| `RESEND_FROM` | Resend sender address | `Taskora <noreply@example.com>` | `Taskora <noreply@yourdomain.com>` |
| `SMTP_HOST` / `SMTP_PORT` | SMTP host and port | *(unset)* | `localhost` / `1025` locally |
| `SMTP_USER` / `SMTP_PASS` | Optional SMTP credentials | *(unset)* | Empty for Mailpit |
| `SMTP_SECURE` | Enable SMTP TLS (`true`/`false`) | `false` | `false` |
| `SMTP_FROM` | SMTP sender header | `Taskora <noreply@example.com>` | `Taskora <noreply@yourdomain.com>` |
| `REDIS_URL` | Optional Upstash / Redis URI | *(unset)* | `rediss://default:<pass>@<host>:6379` |
| `LIVEKIT_URL` | LiveKit Cloud WebSocket URL | *(unset)* | `wss://<project>.livekit.cloud` |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | LiveKit server credentials | *(unset)* | Optional (calls disabled if unset) |
| `RATE_LIMIT_AUTH_MAX` / `RATE_LIMIT_AUTH_WINDOW_MS` | Auth route limiter | `10` / `900000` | Per route + normalized IP |
| `RATE_LIMIT_INVITE_MAX` / `RATE_LIMIT_INVITE_WINDOW_MS` | Invite route limiter | `20` / `900000` | Per route + user ID / IP |
| `RATE_LIMIT_UPLOAD_MAX` / `RATE_LIMIT_UPLOAD_WINDOW_MS` | Upload route limiter | `30` / `900000` | Per route + user ID / IP |
| `RATE_LIMIT_GLOBAL_MAX` / `RATE_LIMIT_GLOBAL_WINDOW_MS` | Global API limiter | `300` / `900000` | Per normalized IP |

#### Frontend (`frontend/.env.local`)

| Variable | Purpose | Default / Behavior | Example |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Express API origin | `http://localhost:4000` | `https://your-api.onrender.com` |
| `NEXT_PUBLIC_APP_URL` | Frontend public URL (OpenGraph metadata) | *(unset)* | `https://taskora-bdzy.vercel.app` |
| `NEXT_PUBLIC_SOCKET_PATH` | Optional Socket.IO path override | *(auto `/socket.io/`)* | `/socket.io/` |

</details>

---

## Testing and Performance Testing

### Automated Backend & Safety Tests

```bash
cd backend
pnpm test                                                   # 14 Jest suites, 73 tests (Supertest + mongodb-memory-server)
node --test performance/tests/production-clamping.test.mjs  # 7 k6 production-clamping & safety tests
pnpm run typecheck                                          # Strict TypeScript check
pnpm run build                                              # Compile backend to dist/
```

*(Frontend provides `pnpm run typecheck`, `pnpm run lint`, and `pnpm run build` in `frontend/`; no Jest/Vitest/Playwright suite is configured on the frontend.)*

### Grafana k6 Load Testing (`backend/performance/k6/`)

Read-only suites ([health.js](backend/performance/k6/health.js) and [api-load.js](backend/performance/k6/api-load.js)) implement `smoke`, `load`, `stress` *(local only)*, `spike` *(local only)*, `soak` *(local only)*, and `cache-compare`. Remote/production targets block `stress`/`spike`/`soak`, require `ALLOW_PRODUCTION_LOAD_TESTS=true`, clamp to `1 VU / 10s` with `>=1.2s` pacing, and disable multi-request cache comparisons.

```bash
cd backend
k6 run -e SCENARIO=smoke performance/k6/health.js
k6 run -e SCENARIO=load -e ACCESS_TOKEN=$ACCESS_TOKEN -e PROJECT_ID=$PROJECT_ID performance/k6/api-load.js
k6 run -e SCENARIO=cache-compare -e ACCESS_TOKEN=$ACCESS_TOKEN -e PROJECT_ID=$PROJECT_ID performance/k6/api-load.js
```

#### Local Experimental L1 Cache Baseline (`cold` vs. `warm`)

Measured locally with `k6.exe v2.2.0` (`SCENARIO=cache-compare`, `K6_CACHE_ITERATIONS=10`) against an ephemeral local `createApp()` + **`mongodb-memory-server`** instance with **`NodeCache` L1 active and `REDIS_URL` unset**:

| Metric | Cold L1 (`n=4`) | Warm L1 (`n=36`) | Change |
|---|---:|---:|---:|
| **Average latency** | `16.55 ms` | `8.78 ms` | **-46.9%** |
| **p50 (median)** | `14.90 ms` | `8.62 ms` | **-42.1%** |
| **p95** | `25.09 ms` | `13.30 ms` | **-47.0%** |

> **Important:** These numbers are local loopback experiments (RAM-backed `mongodb-memory-server`, Redis disabled) and are **not** production benchmarks for Render + MongoDB Atlas + Upstash Redis.

---

## Deployment

Taskora deploys via [render.yaml](render.yaml) (**Render Web Service** for `backend/`) and **Vercel** (Next.js with Root Directory `frontend/`), backed by MongoDB Atlas, Cloudinary (or Cloudflare R2), Resend, and optional Upstash Redis and LiveKit Cloud.

1. **Initialize Atlas Indexes (Once per Cluster):**
   Because `autoIndex` is disabled in production (`!env.isProd`), build schema indexes non-destructively after compiling:
   ```bash
   cd backend
   pnpm run build
   ATLAS_MONGO_URI="mongodb+srv://<user>:<pass>@<cluster>/<db>" pnpm run db:init-indexes:prod
   ```
2. **Backend (Render — `render.yaml`):** Root `backend`, build `corepack enable && pnpm install --frozen-lockfile && pnpm run build`, start `pnpm start`, health check `/health`.
3. **Frontend (Vercel):** Live at **[https://taskora-bdzy.vercel.app](https://taskora-bdzy.vercel.app)** (`Root Directory: frontend`, `NEXT_PUBLIC_API_URL` pointing to Render backend).

---

## Engineering Highlights

- **Refresh-Token Rotation & Reuse Detection:** Stores `bcrypt` hashes (`10` rounds) and `jti` IDs in `RefreshToken` with MongoDB TTL cleanup; replaying a revoked refresh token terminates all active sessions for that user.
- **Role-Based Authorization (`requireProjectRole`):** Resolves caller roles (`viewer < member < admin`) centrally from `Project` before controller logic runs, with owner-only protection on cascading project deletion.
- **L1/L2 Redis Caching & Epoch Invalidation:** Combines bounded L1 LRU `NodeCache` (`maxKeys: 1000`) with optional Upstash Redis (`taskora:v2:*`) using generation tokens (`taskora:v2:ver:<scope>`) to avoid `KEYS` scans plus monotonic `localEpochs` to stop slow in-flight DB reads from poisoning fresh cache invalidations.
- **Atomic Distributed Rate Limiting (`RedisRateLimitStore`):** Executes single-round-trip Lua `EVAL` (`INCR` + `PTTL` + conditional `PEXPIRE`) per limiter category prefix, normalizes IPv4 and RFC 5952 IPv6 `/56` addresses with `node:net`, bounds `SCAN` resets, and fails over cleanly to `BoundedMemoryRateLimitStore`.
- **Optimistic Concurrency Control:** `Task` carries an integer `version`; conflicting concurrent patches with `expectedVersion` fail atomically with HTTP `409 VERSION_CONFLICT`.
- **Real-Time Architecture & k6 Verification:** JWT-authenticated Socket.IO rooms power Kanban updates, edit/call presence, and CRDT-style (`version`/`versionNonce`) Excalidraw whiteboard syncing, while Grafana k6 provides repeatable local baselines under strict non-local safety clamps.

<details>
<summary>Project directory structure & repository notes</summary>

```text
Taskora/
├── backend/
│   ├── src/           # app.ts, index.ts, cache/, config/, controllers/, docs/, middleware/, models/, routes/, scripts/, services/, sockets/, validators/
│   ├── tests/         # 14 Jest + Supertest integration suites
│   ├── performance/   # Grafana k6 load scripts (k6/), clamping tests (tests/), report template (reports/)
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/           # app/ (Next.js 16 App Router), components/ (Kanban, call/, whiteboard/, landing/, ui/), lib/, store/
│   ├── public/        # Brand icons & Open Peeps illustrations
│   ├── .env.example
│   └── package.json
├── docs/              # images/ (5 redacted showcase PNGs), API.md, ARCHITECTURE.md, DEPLOY.md, ENV.md
├── docker-compose.yml # Local MongoDB 7, mongo-express, Silo (S3), Mailpit
└── render.yaml        # Render Web Service config
```

- Internal compatibility identifiers (`sync-backend`, `sync-frontend`, `sync_rt` refresh cookie, and `sync-mongo`/`sync-minio`/`sync-mailpit` Docker container names) remain unchanged in config/code for deployment continuity.

</details>

---

## License

No `LICENSE` file is currently present in this repository; all rights remain with the repository owner unless an open-source license is added.

- **Third-Party Asset Attributions:** Landing hero illustrations by [Open Peeps](https://www.openpeeps.com/) (Pablo Stanley, CC0); collaborative whiteboard powered by [Excalidraw](https://excalidraw.com/) (MIT).
