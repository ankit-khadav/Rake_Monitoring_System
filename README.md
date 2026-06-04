# Rake GPS Live-Tracking Dashboard

Real-time tracking of railway rakes across yards and sidings, with TAT / idle-time analytics, delay alerts, and historical playback.

---

## What it does

| Feature | Detail |
|---|---|
| **Live map** | 5 rakes moving in real time on a Leaflet + OpenStreetMap map |
| **Geofencing** | Yard polygons drawn on the map; entry/exit triggers TAT timers |
| **KPI tiles** | Active rakes, avg TAT vs baseline, total idle time, delayed count |
| **Alerts feed** | Delay / excess-idle / stale-GPS alerts, live + historical |
| **Analytics** | TAT distribution histogram, idle-by-zone bar chart |
| **Rake table** | Sortable rows with dwell, idle, status, priority, stale badge |
| **Playback** | Time-range picker → replay past movements with trails and scrubber |

---

## Architecture

```
┌─────────────────────┐     POST /api/ingest      ┌──────────────────────┐
│  GPS Simulator      │ ────────────────────────▶  │  Express API         │
│  (Node.js / tsx)    │                            │  • REST endpoints    │
│                     │                            │  • Socket.io push    │
│  5 rakes, 3s pings  │                            │  • Geofence (Turf)   │
└─────────────────────┘                            │  • TAT / idle logic  │
                                                   └──────────┬───────────┘
                          ┌──────────────────────┐           │ MySQL 8
                          │  React Dashboard     │           │ positions
                          │  (Vite + Leaflet +   │◀─────────┘ rakes
                          │   Recharts)          │  Socket.io  zones
                          │  :5173               │  + REST     tat_events
                          └──────────────────────┘
```

---

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| **Node.js** | ≥ 20 | `node --version` |
| **npm** | ≥ 9 | bundled with Node |
| **Docker + Docker Compose** | any recent | for MySQL only |

---

## Project Layout

```
rake-tracking/
├── api/                  Express API + Socket.io (TypeScript)
│   ├── src/
│   │   ├── index.ts      entry point
│   │   ├── config.ts     env vars (Zod-validated)
│   │   ├── db.ts         MySQL pool + schema creation
│   │   ├── seed.ts       seed zones + rakes
│   │   ├── socket.ts     io singleton
│   │   ├── types.ts      Zod schemas + TS types
│   │   ├── routes/       ingest.ts, dashboard.ts
│   │   └── services/     geofence.ts, tracking.ts
│   ├── Dockerfile
│   └── .env.example
├── simulator/            GPS emitter (Node.js / tsx)
│   ├── index.ts          drives 5 rakes along a loop route
│   └── .env.example
├── web/                  React dashboard (Vite)
│   ├── src/
│   │   ├── App.tsx
│   │   ├── api.ts        axios + Socket.io client
│   │   ├── types.ts
│   │   └── components/   MapView, Sidebar, BottomPanel, PlaybackView…
│   └── index.html
├── docker-compose.yml    MySQL service (+ optional API service)
└── package.json          npm workspaces root
```

---

## Quick Start

> **Clone → live moving rakes in under 5 minutes.**

```bash
# 1. Install all workspace dependencies
npm install

# 2. Start MySQL
docker compose up -d mysql

# 3. Copy env files (passwords match Docker Compose defaults)
cp api/.env.example      api/.env
cp simulator/.env.example simulator/.env

# 4. Seed zones (3) and rakes (5)
npm run --workspace api seed

# 5. Open four terminals and run:
npm run start:api          # terminal A — API on :5000
npm run start:web          # terminal B — dashboard on :5173
npm run start:simulator    # terminal C — GPS pings every 3 s
# terminal D → open http://localhost:5173
```

You should see five coloured markers gliding across the map, KPI tiles updating every 15 s, and delay/idle alerts appearing in the sidebar.

---

## Setup (step by step)

### 1 · Install dependencies

```bash
npm install
# installs api/, web/, and simulator/ workspaces in one command
```

### 2 · Start MySQL

```bash
docker compose up -d mysql
# starts rake-mysql on port 3306 with database "rake", password "root"
```

Wait ~10 s for MySQL to initialise before seeding.

### 3 · Copy environment files

```bash
cp api/.env.example      api/.env
cp simulator/.env.example simulator/.env
```

Edit `api/.env` if your MySQL credentials differ from the defaults.

### 4 · Seed master data

```bash
npm run --workspace api seed
# inserts 3 zones and 5 rakes; prints geofence verify result
```

Run this once per fresh database.  Re-running is safe (upserts).

---

## Running (Development)

Each service in its own terminal:

```bash
# API — Express + Socket.io on http://localhost:5000
npm run start:api

# Web dashboard — Vite dev server on http://localhost:5173
npm run start:web

# GPS simulator — POSTs pings every 3 s to http://localhost:5000/api/ingest
npm run start:simulator
```

### API health check

```bash
curl http://localhost:5000/health
# → {"status":"ok","db":"connected"}
```

---

## Running with Docker (API + MySQL)

The `docker-compose.yml` ships an `api` service definition (commented out).
Uncomment it to run the API in Docker alongside MySQL:

```bash
# Uncomment the `api:` block in docker-compose.yml, then:
docker compose up -d

# Seed (run against the containerised API's DB)
npm run --workspace api seed

# Start web + simulator locally (they reach the API on localhost:5000)
npm run start:web
npm run start:simulator
```

> The simulator always runs locally.

---

## Configuration Reference

### API (`api/.env`)

| Variable | Default | Description |
|---|---|---|
| `DB_HOST` | `localhost` | MySQL host (`mysql` when API runs in Docker) |
| `DB_USER` | `root` | MySQL user |
| `DB_PASSWORD` | `root` | MySQL password |
| `DB_NAME` | `rake` | Database name |
| `DB_PORT` | `3306` | MySQL port |
| `PORT` | `5000` | API listening port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed origin for CORS + Socket.io |
| `IDLE_SECONDS` | `300` | Seconds of idle (speed ≈ 0) before idle alert fires |
| `STALE_SECONDS` | `120` | Seconds without a ping before rake is marked stale |
| `SPEED_IDLE_KMH` | `1` | Speed threshold (km/h) below which rake is considered idle |

### Simulator (`simulator/.env`)

| Variable | Default | Description |
|---|---|---|
| `API_URL` | `http://localhost:5000/api/ingest` | Full ingest URL |
| `PING_INTERVAL_MS` | `3000` | Milliseconds between position pings |

---

## Connecting a Real GPS Feed

The simulator is a drop-in stand-in for any real GPS / AVLS system.
**Swapping it requires no dashboard changes.**

POST each device ping to `POST /api/ingest`:

```json
{
  "rakeId":    "RAKE-07",
  "lat":       21.1458,
  "lng":       79.0882,
  "speed":     12.5,
  "heading":   045,
  "timestamp": "2026-06-04T08:30:00.000Z"
}
```

| Field | Type | Required | Notes |
|---|---|---|---|
| `rakeId` | string | ✓ | Must match a row in the `rakes` table |
| `lat` | number | ✓ | Decimal degrees |
| `lng` | number | ✓ | Decimal degrees |
| `speed` | number | ✓ | km/h |
| `heading` | number | — | 0–360°, north = 0 |
| `timestamp` | ISO 8601 | ✓ | UTC preferred |

The API returns `200 { ok: true, event: { ... } }` and emits a Socket.io `position` event to all connected dashboards.

**Integration paths:**
- **AVLS / FOIS API** — wrap in a Node/Python script that polls and re-POSTs to `/api/ingest`
- **MQTT broker** — add an MQTT subscriber in `api/src/index.ts` that forwards to `ingest()`
- **Direct device POST** — configure the GPS unit's HTTP endpoint to `POST /api/ingest`

---

## Demo Walkthrough

1. Start everything (see Quick Start above)
2. **Live tab** — watch 5 rakes glide through LOADING-YARD-1, SIDING-A, and DISPATCH-YARD
3. Click a marker → popup shows material, ETA, dwell, idle, status
4. After ~5 min: idle alerts appear in the sidebar (rakes dwelling in yards)
5. Stop the simulator → rakes turn grey and pulse (stale after 120 s)
6. **Playback tab** → select a past 30-min window → Load → ▶ to replay with trails
7. **Analytics panel** → TAT histogram fills as events close; idle-by-zone bars grow

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `GET /health` → `db: disconnected` | MySQL isn't running — `docker compose up -d mysql` |
| Seed fails with "Access denied" | Password mismatch — check `api/.env` vs Docker Compose password |
| Map tiles blank | No internet or OSM rate limit — wait and reload |
| No markers on map | Seed + API + simulator must all be running |
| Socket.io disconnected (red dot) | API not running on `:5000` |
