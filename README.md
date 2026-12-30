# Taskora

**Real-Time Collaborative Project Management Platform**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-Upstash_L2_%2B_Limiter-DC382D?style=flat-square&logo=redis&logoColor=white)](https://redis.io/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socket.io&logoColor=white)](https://socket.io/)
[![Grafana k6](https://img.shields.io/badge/Load_Testing-Grafana_k6-7D64FF?style=flat-square&logo=k6&logoColor=white)](https://k6.io/)

Taskora is a full-stack workspace for software and product teams to plan projects, organize Kanban boards and sprints, draw on shared project whiteboards, discuss tasks with `@mentions`, and join per-task group video calls—without stale board state or silent overwrite races.

- **Repository:** [github.com/Amritansh-11/Taskora](https://github.com/Amritansh-11/Taskora) *(forked from [Shemantipal/sync-main](https://github.com/Shemantipal/sync-main))*
- **Quick Try:** Run `docker compose up -d` and start `backend/` (`pnpm run dev`) + `frontend/` (`pnpm run dev`) locally with **zero cloud accounts required** — [jump to setup](#local-installation-and-setup).

---

## Table of Contents

- [Screenshots and Product Preview](#screenshots-and-product-preview)
- [Features at a Glance](#features-at-a-glance)
- [Technology Stack](#technology-stack)
- [Architecture Overview](#architecture-overview)
- [Core Engineering Decisions](#core-engineering-decisions)
- [Authentication and RBAC](#authentication-and-rbac)
- [Database Design](#database-design)
- [Caching Architecture](#caching-architecture)
- [Distributed Rate Limiting](#distributed-rate-limiting)
- [Real-Time Collaboration](#real-time-collaboration)
- [API Documentation](#api-documentation)
- [Project Structure](#project-structure)
- [Local Installation and Setup](#local-installation-and-setup)
- [Environment Variables](#environment-variables)
- [Docker Infrastructure](#docker-infrastructure)
- [Testing](#testing)
- [Performance Benchmarks](#performance-benchmarks)
- [Security](#security)
- [Deployment](#deployment)
- [Known Limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License and Acknowledgments](#license-and-acknowledgments)

---

## Screenshots and Product Preview

No screenshot image files are currently checked into the repository. The primary user-facing routes implemented in [frontend/src/app/](frontend/src/app) are:

| Surface | Route | What It Renders |
|---|---|---|
| **Landing & Auth** | `/`, `/login`, `/register`, `/forgot-password`, `/reset-password` | Animated hero (`TaskoraCrowdHero`), static CSS/SVG Kanban mockup (`LandingKanbanMockup`), and email-driven auth/reset forms |
| **Workspace Dashboard** | `/dashboard` | Project cards (`active`/`archived`), search & pagination, pending invitations banner (`PendingInvitationsSection`), and global command palette (`Ctrl+K`) |
| **Kanban & Sprint Workspace** | `/projects/[projectId]` | Drag-and-drop Kanban columns (`todo`, `in_progress`, `review`, `completed`), sprint/due-date/priority filters, Calendar view, live edit-presence badges, in-call badges, task drawer (threaded `@mention` comments & attachments), members & activity panels |
| **Collaborative Whiteboard** | `/projects/[projectId]/whiteboard` | Real-time Excalidraw canvas synced over Socket.IO with live teammate pointers and MongoDB persistence |

*(Add actual screenshots under `docs/images/` before referencing image embeds here.)*

---

## Features at a Glance

- **Authentication & Session Protection:** Email/password registration and login (`bcryptjs` cost `12`), short-lived in-memory JWT access tokens (`15m`), `HttpOnly` rotating refresh cookies (`sync_rt`, `30d`), refresh-token reuse detection revoking token families, and isolated JWT password resets.
- **Projects & Scoped RBAC:** Create, update, archive, search, and owner-delete projects with centralized `requireProjectRole` enforcement across `viewer`, `member`, `admin`, and `owner` roles.
- **Tasks, Sprints & Concurrency Control:** Full Kanban task CRUD, bulk updates/deletes, sprint association, due-date calendar view, and atomic `version` / `expectedVersion` optimistic concurrency (`409 VERSION_CONFLICT`).
- **Real-Time Collaboration:** Authenticated Socket.IO rooms for live task sync, live edit-presence indicators (`task:editing`), real-time notifications, threaded task comments (`@mentions`), per-task LiveKit call presence badges, and multi-user Excalidraw whiteboards.
- **File Uploads & Authenticated Streaming:** Memory-buffered `multer` uploads (`5 MB` default, MIME allowlist) stored on Cloudinary (default) or S3-compatible object storage (Cloudflare R2 / local Silo), served via Bearer-authenticated stream proxy (`?stream=1`) or `302` signed URL redirect.
- **Resilient Email & In-App Invitations:** Pluggable `resend`, `smtp` (Mailpit locally), or `console` email delivery; pending dashboard invitations and in-app notifications persist cleanly even when external email delivery fails.
- **Caching, Rate Limiting & Load Testing:** Optional L1 (`NodeCache`) + L2 (Upstash Redis) scoped caching, atomic Redis Lua rate limiting with bounded in-memory failover, and a production-guarded Grafana k6 load-testing suite.

---

## Technology Stack

| Technology | Layer | Purpose |
|---|---|---|
| **Next.js 16** (`^16.0.0`, App Router) | Frontend | Client-driven React SPA shell, routing, metadata |
| **React 19** (`^19.0.0`) & **TypeScript 5** | Frontend | Strictly typed UI components |
| **Tailwind CSS**, **Radix UI**, **Lucide Icons** | Frontend | Styling and accessible UI primitives |
| **Zustand 5** | Frontend | In-memory auth session, normalized `byProject` task cache, notifications |
| **React Hook Form** & **Zod 3** | Frontend | Client form state and validation |
| **`@excalidraw/excalidraw` 0.18** | Frontend | Client-only collaborative drawing canvas (`ssr: false`) |
| **`livekit-client`** & **`@livekit/components-react`** | Frontend | WebRTC group video call UI and media controls |
| **`motion`**, **`cmdk`**, **`sonner`** | Frontend | UI animations, `Ctrl+K` command search palette, toast notifications |
| **Node.js (`>=18`)** & **Express 4** | Backend | HTTP API server and layered middleware pipeline |
| **TypeScript 5.6** | Backend | Strict compilation across services, controllers, and models |
| **MongoDB** & **Mongoose 8** | Database | Primary data store across 11 models, TTL/compound indexes, optimistic locking |
| **Redis (`ioredis` 5)** & **Upstash Redis** | Caching / Rate Limit | Optional shared L2 cache (`taskora:v2:*`) and distributed rate-limit store |
| **`node-cache`** | Caching | Per-process bounded LRU L1 cache (`maxKeys: 1000`, `useClones: true`) |
| **`express-rate-limit` 7** | API Protection | Fixed-window HTTP limiters (`draft-7` headers) backed by `RedisRateLimitStore` |
| **Socket.IO 4.8** | Real-Time | Authenticated WebSocket rooms (`user:*`, `project:*`, `whiteboard:*`) |
| **LiveKit Server SDK 2** | Video Calls | Server-side room token generation (`task-<taskId>`) |
| **Cloudinary** & **AWS SDK S3** | Object Storage | Pluggable `cloudinary` or `s3` (Cloudflare R2 / local Silo) storage |
| **Resend** & **Nodemailer** | Email | Transactional email providers (`resend`, `smtp`, `console`) |
| **`zod`**, **`@asteasolutions/zod-to-openapi`**, **`xss`** | Validation / Docs | Schema validation, OpenAPI spec generation, sanitization |
| **Jest 29**, **Supertest**, **`mongodb-memory-server`** | Testing | Isolated backend integration test suite (`14` suites, `73` tests) |
| **Grafana k6** | Performance | Local baseline/stress benchmarking and production-clamped smoke checks |
| **Docker Compose**, **Render**, **Vercel** | Infrastructure | Local Dev containers; Render Web Service + Vercel Next.js production |

---

## Architecture Overview

Taskora separates HTTP business logic cleanly from Socket.IO delivery while keeping MongoDB as the authoritative source of truth and treating Redis, email, and LiveKit as non-fatal optional/external integrations.

```mermaid
flowchart TB
  Browser["Next.js 16 Frontend<br/>(App Router + Zustand + Socket.IO Client)"]

  subgraph Backend["Express 4 API + Socket.IO Server (Node.js / Render)"]
    RL["Global & Route Rate Limiters<br/>(RedisRateLimitStore)"]
    Auth["JWT Auth (requireAuth)<br/>& Project RBAC (requireProjectRole)"]
    API["Routes -> Zod Validation -> Controllers -> Services"]
    L1["L1 Cache<br/>(NodeCache LRU, max 1000 keys)"]
    MemRL["Bounded Fallback Store<br/>(max 5000 keys/limiter)"]
    WS["Socket.IO Server<br/>(JWT Handshake + Project/Call/Whiteboard Rooms)"]
  end

  Mongo[("MongoDB / Atlas<br/>Primary Source of Truth")]
  Redis[("Upstash Redis (Optional)<br/>L2 Cache + Lua Rate Limit Counters")]
  Storage["Object Storage<br/>Cloudinary (default) or S3 (R2 / Local Silo)"]
  Email["Email Service<br/>Resend (prod) | SMTP / Mailpit (local) | Console"]
  LiveKit["LiveKit Cloud (Optional)<br/>Group Video Rooms"]

  Browser -->|"HTTPS REST + HttpOnly sync_rt"| RL
  Browser <-->|"WebSocket / Polling + JWT"| WS
  RL -->|"Lua EVAL (when Redis ready)"| Redis
  RL -.->|"Fallback on Redis error/absent"| MemRL
  RL --> Auth --> API
  API --> L1
  L1 -.->|"Miss -> L2 (if REDIS_URL ready)"| Redis
  L1 -.->|"Miss -> Query"| Mongo
  API --> Mongo
  API -->|"Upload / Stream / Signed URL"| Storage
  API -.->|"Best-effort reset & invite mail"| Email
  API -.->|"AccessToken grant (if configured)"| LiveKit
  WS --> Mongo
```

### Layer Responsibilities

1. **Frontend (`frontend/src/`)**: Holds short-lived access tokens strictly in Zustand memory (`useAuth`), deduplicates concurrent `401` refresh calls via single-flight `refreshAccessToken()` in [api.ts](frontend/src/lib/api.ts), streams protected attachments as Blob URLs, and maintains a live Socket.IO singleton ([socket.ts](frontend/src/lib/socket.ts)) that re-joins rooms automatically on reconnect.
2. **Middleware Pipeline (`backend/src/middleware/`)**: Enforces `helmet`, CORS origin validation, `1 MB` JSON body limits, distributed `RedisRateLimitStore` rate limiters, JWT verification (`requireAuth`), project-membership role checks (`requireProjectRole`), Zod input validation (`validate`), and unified error shaping (`errorHandler`).
3. **Controllers & Services (`backend/src/controllers/`, `backend/src/services/`)**: Controllers stay thin (decoding requests, invoking services, emitting Socket.IO room broadcasts after DB writes); services own domain rules, optimistic locking, cache invalidation, and external provider adapters.
4. **Data & Caching (`backend/src/models/`, `backend/src/cache/`)**: MongoDB persists all canonical domain state across 11 models, while `cacheService` accelerates read-heavy scoped lists via L1 `NodeCache` and optional L2 Redis without introducing hard runtime coupling to Redis.

---

## Core Engineering Decisions

| Engineering Area | Problem | Chosen Solution & Why It Matters | Trade-Off / Limitation |
|---|---|---|---|
| **L1/L2 Cache Architecture** | Single-process memory caches diverge across horizontal instances, while naive Redis caching adds network RTT to hot reads. | `cacheService` pairs zero-hop L1 LRU `NodeCache` (`maxKeys: 1000`, `useClones: true`) with optional L2 Upstash Redis using `taskora:v2:*` keys. | L1 stays per-process up to TTL (`15s`–`30s`) across multiple instances until L1 expires or local invalidation runs. |
| **Generation-Based Cache Invalidation** | Deleting filtered/paginated cache variations via Redis `KEYS`/`SCAN` on every write is `O(N)` and expensive on shared Redis instances. | `invalidateScope(scope)` increments an integer generation token (`taskora:v2:ver:<scope>`), instantly orphaning stale filtered/paginated sub-keys in `O(1)`. | Expired orphaned keys occupy Redis memory until their `15s`–`30s` TTL naturally expires. |
| **In-Flight Cache Anti-Poisoning** | A slow MongoDB read that started *before* a write mutation could finish *after* invalidation and write stale data into cache. | Tracks monotonic per-process `localEpochs`; `getOrSetScoped` skips populating L1 and L2 if `getLocalEpoch(scope) !== startEpoch`. | Guards single-instance write-vs-read races cleanly; cross-instance writes rely on Redis generation reads prior to query. |
| **Atomic Redis Lua Rate Limiting** | Separate `INCR` followed by `PEXPIRE` can leave permanent non-expiring keys if a process crashes or races between commands. | [redisRateLimitStore.ts](backend/src/middleware/redisRateLimitStore.ts) executes an atomic Lua `EVAL` script performing `INCR`, `PTTL`, and conditional `PEXPIRE` in one round-trip, also self-healing keys with `ttl <= 0`. | Redis `eval` unavailable paths trigger fallback (`BoundedMemoryRateLimitStore`, capped at `5000` keys per limiter). |
| **IPv4 & IPv6 `/56` Normalization** | Raw `req.ip` strings treat IPv4-mapped IPv6 (`::ffff:1.2.3.4`) differently from IPv4 and allow trivial bypass across residential IPv6 `/64` allocations. | [rateLimit.ts](backend/src/middleware/rateLimit.ts) validates IPs via `node:net`, unwraps `::ffff:0:0/96`, strips zone IDs, canonicalizes IPv6 per RFC 5952, and masks to `/56`. | Assumes client IP privacy boundaries match `/56` residential prefixes behind Render's proxy (`trust proxy: 1`). |
| **Optimistic Concurrency Control** | Concurrent Kanban drag/edit operations across open tabs risk silently overwriting another teammate's changes. | `Task` stores an integer `version`; `PATCH` updates with `{ _id, project, version: expectedVersion }` return HTTP `409 VERSION_CONFLICT`, prompting client resync. | Requires clients editing tasks to pass `expectedVersion` (optional in schema for partial integrations). |
| **Refresh Token Rotation & Reuse Detection** | Long-lived refresh cookies stolen via network/host compromise allow persistent session hijacking unless theft is detected. | Stores `bcrypt` hash + unique `jti` in `RefreshToken`; `/refresh` rotates pairs, marks `revokedAt`, and revokes all user sessions if a revoked `jti` is replayed. | Simultaneous legitimate refreshes without client single-flighting could look like reuse; mitigated by frontend single-flight promise. |
| **Project-Scoped RBAC Middleware** | Duplicating membership checks inside service/controller handlers invites privilege escalation omissions on new endpoints. | `requireProjectRole(minRole)` resolves caller role (`viewer < member < admin`) centrally from `Project` before controllers run; `deleteProject` adds an owner-only check. | Executes `Project.findById` on every project-scoped request, creating the ~8.6 ms local latency floor even on cached task/sprint GETs. |
| **Whiteboard & File Transfer Safety** | Unbounded whiteboard payloads, image embedding, or public attachment URLs expose XSS/storage abuse and broken auth downloads. | [whiteboardService.ts](backend/src/services/whiteboardService.ts) rejects image elements, bounds payloads (`500` elements/update, `2 MB` scene), reconciles `version`/`versionNonce`, and saves debounced (`2000ms`); [fileController.ts](backend/src/controllers/fileController.ts) verifies RBAC and streams files with `nosniff` and `Content-Disposition`. | Whiteboard element state reconciliation runs cleanly in process memory per server instance; deletes on Cloudinary/S3 are best-effort. |
| **Production-Safe Load Testing** | Running stress/spike benchmarks accidentally against live production services can exhaust Render CPU, Atlas M0 connections, and Upstash Redis quotas. | [scenarios.js](backend/performance/k6/scenarios.js) restricts full profiles to explicit local hosts, blocks `stress`/`spike`/`soak` remotely, requires `ALLOW_PRODUCTION_LOAD_TESTS=true`, and clamps remote runs to `1 VU / 10s / >=1.2s` pacing. | Requires local or staging test targets for full concurrency characterization. |

---

## Authentication and RBAC

Taskora pairs stateless short-lived Bearer access tokens with stateful server-tracked rotating refresh cookies.

```mermaid
sequenceDiagram
  autonumber
  participant Client as Next.js Client
  participant API as Express Auth API
  participant DB as MongoDB (User + RefreshToken)

  Client->>API: POST /api/auth/login { email, password }
  API->>DB: Verify bcryptjs(12) hash & insert RefreshToken { jti, bcrypt(10) hash, expiresAt }
  API-->>Client: 200 { user, accessToken (15m) } + Set-Cookie: sync_rt (HttpOnly)

  Client->>API: GET /api/projects (Authorization: Bearer accessToken)
  API-->>Client: 200 { success: true, data } or 401 INVALID_TOKEN on expiry

  Note over Client,API: Frontend api.ts single-flight refreshAccessToken() deduplicates parallel 401s
  Client->>API: POST /api/auth/refresh (Cookie: sync_rt)
  API->>DB: Find RefreshToken by jti
  alt Token already revoked (revokedAt set)
    API->>DB: Revoke all active RefreshToken docs for user
    API-->>Client: 401 Refresh token reuse detected — session terminated
  else Valid active token
    API->>DB: Issue rotated token pair + mark previous revokedAt & replacedByJti
    API-->>Client: 200 { accessToken } + rotated Set-Cookie: sync_rt
  end
```

<details>
<summary>Token specifics, cookie rules, and RBAC permission matrix</summary>

- **Dedicated JWT Signing Keys:** `JWT_ACCESS_SECRET` (`15m`), `JWT_REFRESH_SECRET` (`30d`), `JWT_RESET_SECRET` (`30m`), and `JWT_INVITE_SECRET` (`7d`) isolate token compromise across capabilities.
- **Cross-Origin Cookie Handling ([authController.ts](backend/src/controllers/authController.ts)):** `sync_rt` defaults to `SameSite=None; Secure` when `COOKIE_SECURE=true` or `NODE_ENV=production`, and `SameSite=Lax` for local plain HTTP. Setting `COOKIE_SAMESITE=none` without HTTPS falls back safely to `lax`.
- **Session Invalidation on Password Reset:** `resetPassword()` hashes the new password (`bcryptjs` cost `12`) and revokes all unrevoked `RefreshToken` records for that user.

| Capability | `viewer` | `member` | `admin` | `owner` |
|---|:---:|:---:|:---:|:---:|
| Read projects, tasks, sprints, activity, files, comments, whiteboard | Yes | Yes | Yes | Yes |
| Create/edit tasks, bulk-update tasks, create sprints, upload attachments, post comments, draw on whiteboard | No | Yes | Yes | Yes |
| Delete own comments / own uploaded files | No | Yes | Yes | Yes |
| Bulk-delete tasks, update/archive project, invite members, change roles, remove members, delete any task/comment/file | No | No | Yes | Yes |
| Delete entire project (cascading tasks, files, activity, invitations) | No | No | No | Yes |

</details>

---

## Database Design

MongoDB (via Mongoose 8) persists 11 models initialized safely for production in [initIndexes.ts](backend/src/scripts/initIndexes.ts). Automatic runtime index building is disabled in production (`autoIndex: !env.isProd` in [db.ts](backend/src/config/db.ts)), with `mongoose.set('bufferCommands', false)` and explicit `ensureDB()` connection gating per `/api` request so DB failures fail fast instead of hanging.

```mermaid
erDiagram
  USER ||--o{ REFRESH_TOKEN : owns
  USER ||--o{ PROJECT : owns
  USER ||--o{ NOTIFICATION : receives
  PROJECT ||--o{ TASK : contains
  PROJECT ||--o{ SPRINT : schedules
  PROJECT ||--o{ INVITATION : issues
  PROJECT ||--o{ FILE : tracks
  PROJECT ||--o{ ACTIVITY : logs
  PROJECT ||--|| WHITEBOARD : owns_canvas
  SPRINT ||--o{ TASK : groups
  TASK ||--o{ COMMENT : discusses
  TASK ||--o{ FILE : attaches
  COMMENT ||--o{ COMMENT : replies_1_level
```

<details>
<summary>Verified Mongoose models, indexes, pagination, and Atlas index script</summary>

- **Models:** `User`, `RefreshToken`, `Project`, `Invitation`, `Task`, `Comment`, `Sprint`, `File`, `Activity`, `Notification`, `Whiteboard`.
- **TTL Indexes:** `RefreshToken` (`{ expiresAt: 1 }, expireAfterSeconds: 0`) and `Invitation` (`{ expiresAt: 1 }, expireAfterSeconds: 0`).
- **Key Compound Indexes:**
  - `Project`: `{ 'members.user': 1, status: 1, updatedAt: -1 }`
  - `Task`: `{ project: 1, status: 1, priority: 1 }`, `{ project: 1, updatedAt: -1 }`, `{ project: 1, sprintId: 1, updatedAt: -1 }`, `{ project: 1, assignees: 1, updatedAt: -1 }`
  - `Activity`: `{ project: 1, createdAt: -1 }`, `{ project: 1, _id: -1 }` (cursor pagination via `_id < cursor`)
  - `Notification`: `{ user: 1, read: 1, createdAt: -1 }`
  - `Invitation`: `{ email: 1, status: 1, expiresAt: 1 }`
  - `Comment`: `{ taskId: 1, createdAt: 1 }`
  - `Sprint`: `{ projectId: 1, startDate: 1 }`
- **Non-Destructive Atlas Index Init:** `pnpm run db:init-indexes:prod` executes `model.createIndexes()` across all 11 models using `ATLAS_MONGO_URI` (refusing local MongoDB URIs unless `--allow-local` is passed) and never drops pre-existing indexes (`syncIndexes` is avoided).

</details>

---

## Caching Architecture

[cacheService.ts](backend/src/cache/cacheService.ts) orchestrates L1 ([memoryCache.ts](backend/src/cache/memoryCache.ts)) and optional L2 Redis ([redisClient.ts](backend/src/cache/redisClient.ts)) behind `getOrSetScoped`. **Redis is completely optional**—when `REDIS_URL` is unset or Redis disconnects, Taskora runs cleanly on L1 `NodeCache` + MongoDB.

```mermaid
flowchart LR
  Req["Scoped Read<br/>(projects / tasks / sprints / first-page activity)"] --> L1{"L1 NodeCache<br/>{scope}:e{epoch}:{subKey}"}
  L1 -->|"Hit & valid"| Ret["Return Cloned JSON"]
  L1 -->|"Miss"| RedisOk{"Redis ready?"}
  RedisOk -->|"Yes"| Gen["GET taskora:v2:ver:{scope}"]
  Gen --> L2{"L2 Redis GET<br/>taskora:v2:{scope}:g{gen}:{subKey}"}
  L2 -->|"Hit & valid"| FillL1["Populate L1 (if epoch matches)"] --> Ret
  L2 -->|"Miss / Redis error"| Mongo["Query MongoDB (.lean)"]
  RedisOk -->|"No"| Mongo
  Mongo --> Epoch{"localEpoch == startEpoch?"}
  Epoch -->|"Yes"| FillAll["Write L1 + best-effort Redis SET (TTL)"] --> Ret
  Epoch -->|"No (write happened mid-read)"| Ret
```

<details>
<summary>Cached scopes, TTLs, invalidation hooks, and Redis timeouts</summary>

| Scope | Sub-Key | TTL | Bypass Conditions | Invalidated By |
|---|---|---|---|---|
| `projects:<userId>` | `<status\|all>:<page>:<limit>` | `30s` | `search` query present | Project create/update/delete, member role change/remove, invite accept (all affected members) |
| `tasks:<projectId>` | 16-char SHA1 of filter params | `15s` | `search` query present | Task create/update/delete, bulk update/delete, file upload/delete, legacy `addComment` |
| `sprints:<projectId>` | `all` | `30s` | — | Sprint create, project delete |
| `activity:<projectId>` | `first:<limit>` | `15s` | `cursor` query present | `logActivity()`, project delete |

- **Redis Resilience Settings:** `lazyConnect: true`, `enableOfflineQueue: false`, `connectTimeout: 2000 ms`, `commandTimeout: 500 ms`, `maxRetriesPerRequest: 1`, max `5` reconnect attempts before pausing (`reconnectExhausted`), credential redaction, and `30s`-throttled warning logs (`logRedisErrorThrottled`).

</details>

---

## Distributed Rate Limiting

[rateLimit.ts](backend/src/middleware/rateLimit.ts) configures four category-isolated limiters using [RedisRateLimitStore](backend/src/middleware/redisRateLimitStore.ts) with `standardHeaders: 'draft-7'`.

```mermaid
flowchart LR
  Req["HTTP Request"] --> Key["Normalize IPv4 / IPv6 (/56)<br/>or user.id"]
  Key --> RedisUp{"isRedisAvailable()?"}
  RedisUp -->|"Yes"| Eval["Lua EVAL: INCR + PTTL + PEXPIRE"]
  Eval -->|"Success"| Check{"hits > max?"}
  Eval -->|"Error"| Mem["BoundedMemoryRateLimitStore<br/>(max 5000 keys)"]
  RedisUp -->|"No"| Mem
  Mem --> Check
  Check -->|"Yes"| Block["429 RATE_LIMITED"]
  Check -->|"No"| Pass["Proceed to Handler"]
```

<details>
<summary>Prefixes, default limits, IPv6 normalization, and SCAN-based resets</summary>

| Limiter | Redis Key Prefix | Key Basis | Default Limit | Target Routes |
|---|---|---|---|---|
| `authLimiter` | `taskora:v1:rl:auth:` | `<METHOD>:<route>:ip:<normIp>` | `10` / `15m` | `/api/auth/register`, `/login`, `/forgot-password`, `/reset-password` |
| `inviteLimiter` | `taskora:v1:rl:invite:` | `<METHOD>:<route>:u:<userId>` (IP fallback) | `20` / `15m` | Project invites & accept/decline endpoints |
| `uploadLimiter` | `taskora:v1:rl:upload:` | `<METHOD>:<route>:u:<userId>` (IP fallback) | `30` / `15m` | `POST /api/projects/:projectId/files` |
| `globalLimiter` | `taskora:v1:rl:global:` | `ip:<normIp>` | `300` / `15m` | All Express routes including `GET /health` |

- **IP Normalization:** Uses `node:net` (`isIPv4`, `isIPv6`), unwraps `::ffff:0:0/96` in compressed/expanded/dotted/hex forms, preserves IPv4 cleanly, and groups IPv6 into RFC 5952 `/56` subnets (`normalizeClientIp`).
- **Prefix-Safe `resetAll()`:** Clears the fallback map and runs bounded `SCAN MATCH <prefix>* COUNT 100` (capped at `100` iterations, never calling `KEYS`), verifies prefix match before `DEL`, and logs a throttled warning (`rate_limit_reset_all_incomplete`) if a non-zero cursor remains after 100 batches.

</details>

---

## Real-Time Collaboration

Socket.IO runs on the same HTTP server (`backend/src/sockets/index.ts`) and authorizes every connection during the handshake using the user's JWT access token.

- **User & Project Rooms:** Clients automatically join `user:<userId>` on connect for real-time `notification` events and Sonner toasts. Opening a project calls `project:join` (membership verified in MongoDB), enabling live `task:created|updated|deleted|bulk_*`, `comment:created|deleted`, `task:editing|stop_editing`, `call:presence|snapshot`, and `project:*` updates.
- **Task Group Video Calls (`callPresence.ts`):** Tracks active participants per task in memory and broadcasts live `"N in call"` counts (`call:presence`). When a task's participant count moves from `0` to `1`, other project members receive a `call_started` notification (rate-limited in memory to once per 5 minutes per task).
- **Collaborative Excalidraw Whiteboard (`whiteboard.ts` & `whiteboardService.ts`):** Joins `whiteboard:<projectId>`, loads saved scenes from MongoDB (`whiteboard:init`), throttles element updates (`40/s`) and pointers (`40/s`), merges elements deterministically (`version` then `versionNonce`), rejects `image` elements server-side, enforces `viewOnly` for `viewer` roles, and persists dirty scenes on a `2000ms` debounce and graceful shutdown.

---

## API Documentation

- **Local Base URL:** `http://localhost:4000`
- **Swagger UI:** `http://localhost:4000/docs`
- **OpenAPI Spec JSON:** `http://localhost:4000/docs.json`
- **Standard Envelopes:** `{ "success": true, "data": ..., "meta"?: { ... } }` and `{ "success": false, "error": { "code": "...", "message": "...", "details"?: ... } }`.

| Resource Group | Base Path | Auth & RBAC | Verified Endpoints |
|---|---|---|---|
| **Health & Docs** | `/`, `/health` | Public (`globalLimiter` on `/health`) | `GET /health`, `GET /docs`, `GET /docs.json` |
| **Authentication** | `/api/auth` | Public except `GET /me` (Bearer) | `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `GET /me` |
| **Projects & Members** | `/api/projects` | Bearer (`requireProjectRole` on `/:projectId*`) | `GET /`, `POST /`, `GET /:projectId`, `PATCH /:projectId`, `DELETE /:projectId`, `GET /:projectId/activity`, `PATCH /:projectId/members/:userId`, `DELETE /:projectId/members/:userId` |
| **Invitations** | `/api/projects` | Bearer (`admin` invites; invitee lists/acts) | `POST /:projectId/invites`, `GET /invitations/pending`, `POST /accept-invite`, `POST /invitations/:invitationId/accept`, `POST /invitations/:invitationId/decline` |
| **Tasks** | `/api/projects/:projectId/tasks` | Bearer + `viewer`/`member`/`admin` | `GET /`, `POST /`, `GET /:taskId`, `PATCH /:taskId`, `DELETE /:taskId`, `POST /bulk-update`, `POST /bulk-delete` |
| **Comments** | `/api/projects/:projectId/tasks/:taskId/comments` | Bearer + `viewer` (list), `member` (create), author/`admin` (delete) | `GET /`, `POST /`, `DELETE /:commentId` |
| **Sprints** | `/api/projects/:projectId/sprints` | Bearer + `viewer` (list), `member` (create) | `GET /`, `POST /` |
| **Files** | `/api/projects/:projectId/files` | Bearer + `viewer` (list/download), `member` (upload/delete) | `GET /`, `POST /`, `GET /:fileId/download` (`?stream=1` or `302`), `DELETE /:fileId` |
| **Video Calls** | `/api/tasks` | Bearer + Project membership check | `POST /:taskId/call/token` |
| **Search** | `/api/search` | Bearer (caller's projects) | `GET /?q=<query>` |
| **Notifications** | `/api/notifications` | Bearer (`req.user.id`) | `GET /`, `POST /mark-read` |

> **Swagger Sync Note:** `/docs` and `/docs.json` (`backend/src/docs/openapi.ts`) cover core `Auth`, `Projects`, `Tasks`, `Files`, and `Notifications`; the newer `Sprints`, `Comments`, `Search`, `Call`, and pending/ID `Invitations` endpoints are live in Express ([app.ts](backend/src/app.ts)) and covered by Jest tests, but are not yet registered in `openapi.ts`.

---

## Project Structure

This repository has **no root `package.json`** or monorepo workspace; `backend/` and `frontend/` are standalone `pnpm` packages with separate lockfiles.

```text
sync-main/
├── backend/
│   ├── src/
│   │   ├── app.ts                # Express factory, CORS, helmet, ensureDB gate, routers
│   │   ├── index.ts              # HTTP/Socket boot & graceful shutdown
│   │   ├── cache/                # memoryCache.ts (L1), redisClient.ts, cacheService.ts (L1/L2)
│   │   ├── config/               # env.ts (Zod), db.ts, logger.ts, cloudinary.ts
│   │   ├── controllers/          # Thin HTTP adapters
│   │   ├── docs/                 # openapi.ts & swagger.ts (/docs, /docs.json)
│   │   ├── middleware/           # auth, rbac, validate, rateLimit, redisRateLimitStore, errorHandler, upload
│   │   ├── models/               # 11 Mongoose models + indexes
│   │   ├── routes/               # Express route modules
│   │   ├── scripts/              # initIndexes.ts (safe Atlas index initializer)
│   │   ├── services/             # Domain logic + email (resend/smtp/console) + storage (cloudinary/s3)
│   │   ├── sockets/              # Socket.IO server, call presence, whiteboard sync
│   │   └── validators/           # Zod schemas
│   ├── tests/                    # 14 Jest + Supertest suites (mongodb-memory-server)
│   ├── performance/              # k6 scripts (k6/), clamping tests (tests/), report template (reports/)
│   ├── .env.example              # Backend environment template
│   ├── jest.config.js            # Jest configuration
│   └── package.json              # Name: sync-backend
├── frontend/
│   ├── src/
│   │   ├── app/                  # Next.js 16 App Router pages
│   │   ├── components/           # Kanban, dialogs, calendar, whiteboard, LiveKit call UI, landing, Shadcn UI
│   │   ├── lib/                  # api.ts, socket.ts, types.ts, utils.ts, activity-labels.ts
│   │   └── store/                # Zustand stores (auth, tasks, notifications)
│   ├── public/                   # Icons + Open Peeps SVG assets (01.svg..20.svg)
│   ├── .env.example              # Frontend environment template
│   ├── next.config.mjs           # Next.js configuration
│   └── package.json              # Name: sync-frontend
├── docs/                         # Detailed decision & deployment notes
├── docker-compose.yml            # Local MongoDB 7, mongo-express, Silo (S3), Mailpit
└── render.yaml                   # Render backend deployment blueprint
```

---

## Local Installation and Setup

### Prerequisites

- **Node.js `>= 18`** (`backend/package.json` `engines.node`; locally tested on Node `v22.14.0`)
- **pnpm** (`corepack enable` or standalone `pnpm`)
- **Docker Desktop** (for local MongoDB, local S3 storage, and Mailpit SMTP catcher)
- **Git**

### 1. Clone the Repository

**macOS / Linux / Git Bash:**
```bash
git clone https://github.com/Amritansh-11/Taskora.git
cd Taskora
```

**Windows PowerShell:**
```powershell
git clone https://github.com/Amritansh-11/Taskora.git
Set-Location Taskora
```

### 2. Start Local Docker Services

From the repository root:

```bash
docker compose up -d
docker compose ps
```

### 3. Configure and Start the Backend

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

### 4. Configure and Start the Frontend

In a second terminal from the repository root:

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

### 5. Local Verification URLs

| Service | URL |
|---|---|
| **Frontend App** | `http://localhost:3000` |
| **Backend Health** | `http://localhost:4000/health` |
| **Swagger API Docs** | `http://localhost:4000/docs` |
| **Mailpit Web Inbox** | `http://localhost:8025` |
| **Silo S3 Console** | `http://localhost:9001` *(credentials in `.env.example` / `docker-compose.yml`)* |
| **mongo-express UI** | `http://localhost:8081` |

### Basic Setup Troubleshooting

- **`MongoServerSelectionError` / DB connect timeout:** Ensure `docker compose up -d` completed cleanly and `mongo` shows `(healthy)` via `docker compose ps`.
- **401 loop or missing refresh cookie locally:** Confirm `COOKIE_SECURE=false` in `backend/.env` when accessing over plain `http://localhost` (browser ignores `Secure` cookies on HTTP).
- **Attachment uploads fail locally:** Ensure `STORAGE_PROVIDER=s3` and `minio-init` completed so the local `sync` bucket exists at `http://localhost:9000`.
- **Emails not arriving in Mailpit:** Ensure `EMAIL_PROVIDER=smtp`, `SMTP_HOST=localhost`, and `SMTP_PORT=1025`.

---

## Environment Variables

Validated at startup by Zod in [backend/src/config/env.ts](backend/src/config/env.ts). Never commit real credentials or `.env` files.

### Backend (`backend/.env` — Template: [backend/.env.example](backend/.env.example))

#### Core, Database, Authentication & Cookies

| Variable | Purpose | Required | Default (`env.ts`) | Safe Placeholder |
|---|---|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `production`, `test`) | Optional | `development` | `development` |
| `PORT` | HTTP server port | Optional | `4000` | `4000` |
| `LOG_LEVEL` | Pino logger level | Optional | `info` | `info` |
| `CORS_ORIGINS` | Comma-separated allowed browser origins | Optional | `http://localhost:3000,https://sync-main.vercel.app` | `http://localhost:3000` |
| `APP_URL` | Public backend URL used in email links | Optional | `http://localhost:4000` | `http://localhost:4000` |
| `FRONTEND_URL` | Frontend URL for reset/invite links | Optional | `http://localhost:3000` | `http://localhost:3000` |
| `MONGO_URI` | MongoDB connection string | **Required** | — | `mongodb://localhost:27017/sync` |
| `ATLAS_MONGO_URI` | Used explicitly by `db:init-indexes` script | Only for `initIndexes.ts` | — | `mongodb+srv://<user>:<pass>@<cluster>/<db>` |
| `JWT_ACCESS_SECRET` | Access token signing key (`>=16` chars) | **Required** | — | `<random-base64-secret>` |
| `JWT_REFRESH_SECRET` | Refresh token signing key (`>=16` chars) | **Required** | — | `<random-base64-secret>` |
| `JWT_RESET_SECRET` | Password reset token key (`>=16` chars) | **Required** | — | `<random-base64-secret>` |
| `JWT_INVITE_SECRET` | Invite token signing key (`>=16` chars) | **Required** | — | `<random-base64-secret>` |
| `ACCESS_TOKEN_TTL` | Access token expiration | Optional | `15m` | `15m` |
| `REFRESH_TOKEN_TTL` | Refresh token expiration | Optional | `30d` | `30d` |
| `RESET_TOKEN_TTL` | Password reset link expiration | Optional | `30m` | `30m` |
| `INVITE_TOKEN_TTL` | Project invitation expiration | Optional | `7d` | `7d` |
| `COOKIE_DOMAIN` | Optional cookie `Domain` attribute | Optional | *(unset)* | *(empty)* |
| `COOKIE_SECURE` | Require HTTPS for `sync_rt` cookie (`false` locally) | Optional | `true` | `false` *(in `.env.example`)* |
| `COOKIE_PATH` | Browser-visible path for `sync_rt` cookie | Optional | `/api/auth` | `/api/auth` |
| `COOKIE_SAMESITE` | `lax`, `strict`, or `none` (auto if unset) | Optional | *(auto from `COOKIE_SECURE`)* | *(unset / `none` cross-origin)* |

#### Storage, Email, Caching, Rate Limits & Video Calls

| Variable | Purpose | Required | Default (`env.ts`) | When Needed / Placeholder |
|---|---|---|---|---|
| `STORAGE_PROVIDER` | Active file backend (`cloudinary` or `s3`) | Optional | `cloudinary` | `.env.example` sets `s3` for local Silo |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud identifier | Conditional | *(unset)* | Needed when `STORAGE_PROVIDER=cloudinary` (`<cloud-name>`) |
| `CLOUDINARY_API_KEY` | Cloudinary API key | Conditional | *(unset)* | Needed when `STORAGE_PROVIDER=cloudinary` (`<api-key>`) |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | Conditional | *(unset)* | Needed when `STORAGE_PROVIDER=cloudinary` (`<api-secret>`) |
| `CLOUDINARY_UPLOAD_FOLDER` | Cloudinary upload folder | Optional | `sync` | `sync` |
| `S3_ENDPOINT` | Custom S3 endpoint URL (Silo or Cloudflare R2) | Conditional | *(unset)* | `http://localhost:9000` (local) / R2 URL |
| `S3_REGION` | S3 bucket region (`auto` for R2) | Optional | `us-east-1` | `us-east-1` |
| `S3_BUCKET` | Target S3 bucket name | Optional | `sync` | `sync` |
| `S3_ACCESS_KEY` | S3 access key | Conditional | *(unset)* | Needed for `s3` (`minioadmin` local Docker default) |
| `S3_SECRET_KEY` | S3 secret key | Conditional | *(unset)* | Needed for `s3` (`minioadmin` local Docker default) |
| `S3_FORCE_PATH_STYLE` | Force path-style S3 requests (`true`/`false`) | Optional | `true` | `true` |
| `S3_PUBLIC_URL_BASE` | Optional base URL override for S3 downloads | Optional | *(unset)* | `http://localhost:9000/sync` |
| `MAX_FILE_SIZE_MB` | Maximum uploaded attachment size (MB) | Optional | `5` | `5` |
| `EMAIL_PROVIDER` | Active email backend (`resend`, `smtp`, `console`) | Optional | `console` | `.env.example` sets `smtp` for Mailpit |
| `RESEND_API_KEY` | Resend API key | Conditional | *(unset)* | Required in prod if `EMAIL_PROVIDER=resend` (`<resend-key>`) |
| `RESEND_FROM` | From address for Resend | Optional | `Taskora <noreply@example.com>` | `Taskora <noreply@yourdomain.com>` |
| `SMTP_HOST` | SMTP server hostname | Conditional | *(unset)* | Required in prod if `EMAIL_PROVIDER=smtp` (`localhost` local) |
| `SMTP_PORT` | SMTP server port | Conditional | *(unset)* | Required in prod if `EMAIL_PROVIDER=smtp` (`1025` local) |
| `SMTP_USER` | SMTP username | Optional | *(unset)* | *(empty for Mailpit)* |
| `SMTP_PASS` | SMTP password | Optional | *(unset)* | *(empty for Mailpit)* |
| `SMTP_SECURE` | Enable SMTP TLS (`true`/`false`) | Optional | `false` | `false` |
| `SMTP_FROM` | From address for SMTP emails | Optional | `Taskora <noreply@example.com>` | `Taskora <noreply@local.test>` |
| `REDIS_URL` | Optional Redis connection URI (`redis://` or `rediss://`) | Optional | *(unset)* | Upstash `rediss://default:<pass>@<host>:6379` |
| `LIVEKIT_URL` | LiveKit Cloud WebSocket URL | Optional | *(unset)* | `wss://<project>.livekit.cloud` (video disabled if unset) |
| `LIVEKIT_API_KEY` | LiveKit Cloud API key | Optional | *(unset)* | `<livekit-api-key>` |
| `LIVEKIT_API_SECRET` | LiveKit Cloud API secret | Optional | *(unset)* | `<livekit-api-secret>` |
| `RATE_LIMIT_AUTH_MAX` | Max requests per auth window | Optional | `10` | `10` |
| `RATE_LIMIT_AUTH_WINDOW_MS` | Auth rate-limit window (ms) | Optional | `900000` | `900000` |
| `RATE_LIMIT_INVITE_MAX` | Max requests per invite window | Optional | `20` | `20` |
| `RATE_LIMIT_INVITE_WINDOW_MS` | Invite rate-limit window (ms) | Optional | `900000` | `900000` |
| `RATE_LIMIT_UPLOAD_MAX` | Max requests per upload window | Optional | `30` | `30` |
| `RATE_LIMIT_UPLOAD_WINDOW_MS` | Upload rate-limit window (ms) | Optional | `900000` | `900000` |
| `RATE_LIMIT_GLOBAL_MAX` | Max requests per global window | Optional | `300` | `300` |
| `RATE_LIMIT_GLOBAL_WINDOW_MS` | Global rate-limit window (ms) | Optional | `900000` | `900000` |

### Frontend (`frontend/.env.local` — Template: [frontend/.env.example](frontend/.env.example))

| Variable | Purpose | Required | Code Fallback | Safe Placeholder |
|---|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend base URL without trailing slash | **Required** (for non-local) | `http://localhost:4000` | `http://localhost:4000` or `https://your-api.onrender.com` |
| `NEXT_PUBLIC_APP_URL` | Public frontend URL for Next.js metadata | Optional | *(unset)* | `http://localhost:3000` |
| `NEXT_PUBLIC_SOCKET_PATH` | Override auto-derived `/socket.io/` path | Optional | *(auto-derived)* | `/socket.io/` |

---

## Docker Infrastructure

[docker-compose.yml](docker-compose.yml) runs local development dependencies only (not intended for production):

| Service | Container | Image Tag | Ports | Role |
|---|---|---|---|---|
| `mongo` | `sync-mongo` | `mongo:7` | `27017` | Local MongoDB database (`mongo-data` volume) |
| `mongo-express` | `sync-mongo-express` | `mongo-express:1.0` | `8081` | Browser admin UI for MongoDB |
| `minio` | `sync-minio` | `docker.io/pgsty/silo:RELEASE.2026-12-26T00-00-00Z` | `9000`, `9001` | Silo S3-compatible object storage & web UI |
| `minio-init` | `sync-minio-init` | `docker.io/pgsty/mc:RELEASE.2026-12-26T00-00-00Z` | — | Creates local `sync` bucket with download policy |
| `mailpit` | `sync-mailpit` | `axllent/mailpit:v1.20` | `1025`, `8025` | SMTP server + web inbox for testing email links |

> No Redis container is defined in `docker-compose.yml`. Local development defaults to L1 `NodeCache` + `BoundedMemoryRateLimitStore` cleanly with `REDIS_URL` unset.

```bash
docker compose up -d       # Start all local infrastructure containers
docker compose ps          # Check container status and healthchecks
docker compose logs -f     # Tail logs across containers
docker compose down        # Stop containers cleanly
docker compose down -v     # Stop containers and remove persisted volumes
```

---

## Testing

### Backend Test Suites (`backend/tests/` + `backend/performance/tests/`)

All Jest suites use **Supertest** + **`mongodb-memory-server`** (no external MongoDB or Redis required) and verified `14 passed / 14 total` (**`73 passed` tests**) on the last local run:

- **Auth & Sessions:** `auth.test.ts`, `refresh-cookie.test.ts` (registration, rotation, reuse family revocation, cookie `SameSite`/`Secure` rules)
- **Tasks, Comments, Sprints & Search:** `tasks.test.ts` (optimistic `409`), `comments.test.ts` (1-level threads, `@mentions`), `sprints-calendar.test.ts`, `search.test.ts`
- **Files & Storage:** `files.test.ts` (mocked S3), `cloudinary-files.test.ts` (signed downloads, legacy fallback, MIME/Disposition safety)
- **Email & Invitations:** `email.test.ts` (Mailpit SMTP, Resend errors, persistent DB invites on email failure)
- **Cache & Rate Limiting:** `cache-phase1.test.ts`, `cache-redis.test.ts`, `rate-limit.test.ts` (Lua `EVAL` atomicity, IPv4/IPv6 `/56` keys, bounded `SCAN`, non-zero cursor cap warning)
- **Calls & Whiteboard:** `call.test.ts` (`call_started` debounce, LiveKit tokens), `whiteboard.test.ts` (CRDT reconciliation, viewer guard, image rejection)

```bash
cd backend
pnpm test                                                   # 14 Jest suites, 73 tests
node --test performance/tests/production-clamping.test.mjs  # 7 k6 safety clamping tests
pnpm run typecheck                                          # Strict TypeScript check
pnpm run build                                              # Compile to dist/
```

### Frontend Verification

`frontend/package.json` supports static checks (`pnpm run typecheck`, `pnpm run lint`, `pnpm run build`). No Jest, Vitest, or Playwright frontend test suite is configured.

---

## Performance Benchmarks

Phase 4 includes a read-only Grafana **k6** suite in [backend/performance/k6/](backend/performance/k6/README.md) with report scaffolding at [report-template.md](backend/performance/reports/report-template.md).

- **Implemented Scenarios (`scenarios.js`):** `smoke`, `load`, `stress` *(local only)*, `spike` *(local only)*, `soak` *(local only)*, and `cache-compare` (cold initial probe vs. repeated warm-window probes).
- **Production Safety Guardrails:** Only explicit loopback hostnames (`localhost`, `127.0.0.1`, `::1`, `[::1]`, `host.docker.internal`) permit local concurrency scenarios. Remote/production targets unconditionally block `stress`, `spike`, and `soak`, require `ALLOW_PRODUCTION_LOAD_TESTS=true`, clamp allowed runs (`smoke`, `load`, `cache-compare`) to `1` VU for `10s` with `>= 1.2s` pacing, disable `runCacheComparisonIteration()`, and label both `Requested scenario` and `Effective scenario`.

### Local Experimental Measurements (Cold L1 vs. Warm L1)

Measured locally using `k6.exe v2.2.0` (`SCENARIO=cache-compare`, `K6_CACHE_ITERATIONS=10`, `K6_CACHE_PROBE_LIMIT=17`) against an ephemeral local `createApp()` + **`mongodb-memory-server`** process with **`NodeCache` L1 enabled and no Redis connection (`REDIS_URL` unset)**:

| Metric | Cold L1 (`n=4`) | Warm L1 (`n=36`) | Change (Warm vs. Cold) |
|---|---:|---:|---:|
| **Average latency** | `16.55 ms` | `8.78 ms` | **-46.9%** |
| **p50 (median)** | `14.90 ms` | `8.62 ms` | **-42.1%** |
| **p95** | `25.09 ms` | `13.30 ms` | **-47.0%** |

> **Measurement Caveats:**
> - **Local experimental only:** Loopback RTT against RAM-backed `mongodb-memory-server` with Redis disabled is not comparable to Render + MongoDB Atlas + Upstash Redis production traffic.
> - **No production or Redis-enabled k6 benchmarks recorded yet:** Live production capacity, Atlas WAN latency, and L2 Upstash cache benchmarks have not been measured under load tests.
> - **Observed local bottleneck:** Even when `tasks`, `sprints`, and `activity` hit L1 cache, `requireProjectRole` performs a MongoDB `Project.findById` lookup on every request.

---

## Security

- **Password & Token Protection:** `bcryptjs` (`12` rounds) for passwords, `bcrypt` (`10` rounds) for stored refresh tokens, `sha256` hashes for invitation tokens, and client memory (`Zustand`) instead of `localStorage` for JWT access tokens.
- **Session Theft & Reset Hygiene:** Refresh-token rotation with replay reuse detection revoking all active user sessions; password resets revoke all existing sessions.
- **HTTP & Validation Hardening:** `helmet`, origin allowlist CORS with credentials (including Vercel preview pattern matching `^https://sync-main[^.]*\.vercel\.app$`), `1 MB` JSON body cap, Zod request validation (`422`), `escapeRegex` search escaping, MIME allowlists + size caps on uploads, `nosniff`/`private, no-store` streamed download headers, and credential redaction in Pino logs.
- **Audit Disclaimer:** No third-party security audit or penetration test has been performed.

---

## Deployment

Taskora is configured via [render.yaml](render.yaml) for **Render (backend)** paired with **Vercel (frontend)**, backed by MongoDB Atlas, Cloudinary (or Cloudflare R2), Resend, and optional Upstash Redis and LiveKit Cloud.

1. **MongoDB Atlas Indexes (Run Once per Production Cluster):**
   Because `autoIndex` is disabled in production (`!env.isProd`), create schema indexes non-destructively from `backend/` after compiling (`pnpm run build`):
   ```bash
   ATLAS_MONGO_URI="mongodb+srv://<user>:<pass>@<cluster>/<db>" pnpm run db:init-indexes:prod
   ```
2. **Backend (Render Web Service — `render.yaml`):**
   - **Root Directory:** `backend`
   - **Build Command:** `corepack enable && pnpm install --frozen-lockfile && pnpm run build`
   - **Start Command:** `pnpm start` (`node dist/index.js`)
   - **Health Check Path:** `/health`
   - **Required Secrets/Vars:** `NODE_ENV=production`, `MONGO_URI`, all four `JWT_*_SECRET` values, `CORS_ORIGINS`, `APP_URL`, `FRONTEND_URL`, `COOKIE_SECURE=true`, `STORAGE_PROVIDER` (`cloudinary` with `CLOUDINARY_*` or `s3` with `S3_*` for R2), `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` + `RESEND_FROM`, plus optional `REDIS_URL` (Upstash `rediss://...`) and `LIVEKIT_*`.
   - *(Note: `render.yaml` pre-declares `STORAGE_PROVIDER=s3` for R2, whereas `env.ts` defaults to `cloudinary` if omitted.)*
3. **Frontend (Vercel):**
   - Import the repo with **Root Directory** set to `frontend` and Next.js preset.
   - Configure `NEXT_PUBLIC_API_URL` (Render backend URL, no trailing slash) and `NEXT_PUBLIC_APP_URL` (Vercel frontend URL).

---

## Known Limitations

- **Single-Instance Real-Time Coordination:** No `@socket.io/redis-adapter` is configured; call presence, `call_started` cooldown state, and whiteboard debounced timers reside in single-instance process memory.
- **No HTTP Cache Diagnostics Endpoint:** Cache hit/miss metrics inside `cacheService` are intentionally not exposed over HTTP to avoid leaking Redis infrastructure details.
- **Retained Legacy `SYNC` Identifiers:** `package.json` names (`sync-backend`, `sync-frontend`), Docker container names (`sync-mongo`, `sync-minio`, `sync-mailpit`), cookie `sync_rt`, default bucket/folder/DB (`sync`), and Vercel CORS regex retain `sync` naming for compatibility.
- **Stale Documentation Drift:** [docs/DEPLOY.md](docs/DEPLOY.md) and comments in [backend/src/index.ts](backend/src/index.ts) still mention a `vercel.json` `experimentalServices` single-deploy setup that has since been removed; [frontend/README.md](frontend/README.md) lists `Next.js 14` while `frontend/package.json` runs `Next.js ^16.0.0`.
- **OpenAPI Spec Coverage Gap:** [openapi.ts](backend/src/docs/openapi.ts) omits newer Express endpoints (`/sprints`, `/comments`, `/search`, `/tasks/:taskId/call/token`, `/invitations/pending|accept|decline`).
- **Best-Effort Side Effects & No Frontend Tests:** Email sends, activity logging, and Cloudinary/S3 cleanup on cascade delete do not use a background retry queue, and `frontend/` has no automated test suite.

---

## Roadmap

- Cache project RBAC lookups (`requireProjectRole`) with short-TTL invalidation on member/project changes and cache single-project reads (`GET /api/projects/:projectId`).
- Add `@socket.io/redis-adapter` to scale Socket.IO rooms, call presence, and whiteboard sync horizontally.
- Add a Redis-backed job queue (e.g., BullMQ) for retryable email delivery and orphaned storage cleanup.
- Update [docs/DEPLOY.md](docs/DEPLOY.md), [openapi.ts](backend/src/docs/openapi.ts), and [frontend/README.md](frontend/README.md) to reflect `Next.js 16` and all active endpoints.
- Add automated frontend unit/component and Playwright E2E suites.

---

## Contributing

1. Fork the repo and create a feature branch (`git checkout -b feat/short-description`).
2. Respect the backend layer boundaries (`routes -> controllers -> services -> models`).
3. Run verification checks before opening a PR:
   - `cd backend && pnpm run typecheck && pnpm test && pnpm run build`
   - `cd backend && node --test performance/tests/production-clamping.test.mjs`
   - `cd frontend && pnpm run typecheck && pnpm run lint && pnpm run build`
4. Never commit `.env` files, credentials, tokens, or ad-hoc benchmark output files.
5. Open a pull request summarizing scope, rationale, and checks run.

---

## License and Acknowledgments

- **License:** No `LICENSE` file exists in this repository, and no open-source license has been granted. All rights remain reserved by the repository owner unless a license is added.
- **Third-Party Assets & Libraries:**
  - Landing hero illustrations: [Open Peeps](https://www.openpeeps.com/) by Pablo Stanley (CC0)
  - Collaborative whiteboard canvas: [Excalidraw](https://excalidraw.com/) (MIT)
