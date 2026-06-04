# Architecture Document — Rake / GPS Live-Tracking Dashboard

**Problem statement:** Traffic (RSP) — "Live dashboard integrated with GPS tracking to continuously monitor rake movement, faster turnaround time (TAT), and reduced idle time."
**Objective:** Real-time tracking of rakes across yards and sidings, with TAT/idle-time analytics, delay/bottleneck alerts, prioritization, and historical turnaround optimization.

**Architecture decisions (locked):**
- Database: **MongoDB** (high-frequency GPS pings = time-series; geospatial queries native via 2dsphere).
- Production deployment: **Hybrid (edge GPS ingest at sites + cloud dashboard/aggregation)**.
- PoC GPS: **simulated coordinate feed** — presented as pluggable to the live GPS/AVLS system.
- App layer: **MERN** (React + Leaflet map, Express/Node, MongoDB).

---

## 1. Technical Details (Local PoC Setup)

```
[GPS feed]                 [Ingest API - Node/Express]        [Dashboard - React]
 simulated emitter   -->    REST/MQTT receiver           -->   Leaflet map (live markers)
 (script)                   -> MongoDB (positions)              Socket.io live updates
                            -> TAT/idle computation             KPI tiles + alerts
```

**Components**

1. **GPS feed (PoC simulator):** a script that emits position pings `{rakeId, lat, lng, speed, timestamp}` for several rakes moving along predefined yard/siding routes.
2. **Ingest API (Node/Express):** receives pings, stores in MongoDB (time-series collection), runs zone/geofence logic (enter/exit yard → start/stop TAT timers), and pushes live positions to the dashboard via Socket.io.
3. **Dashboard (React + Leaflet):** live map of moving rakes, TAT/idle tiles, delay alerts, historical playback.

**Local setup steps (PoC)**

```bash
# MongoDB (Docker)
docker run -d -p 27017:27017 --name rake-mongo mongo:7

# API
cd api && npm install && npm run dev          # Express + Socket.io on :5000

# GPS simulator
node simulator/gps-emitter.js                  # posts pings to API

# Dashboard
cd web && npm install && npm run dev           # Vite React on :5173
```

**MongoDB modeling**
- `positions` — time-series collection (`timeField: timestamp`, `metaField: rakeId`), 2dsphere index on location.
- `rakes` — master (rakeId, material type, quantity, source, ETA, status, priority).
- `zones` — yards/sidings as GeoJSON polygons (geofences).
- `tat_events` — computed entry/exit + dwell/idle durations per rake per zone.

**PoC-accelerating choices:**
- **Use MongoDB's native geospatial queries** (`$geoWithin` against the `zones` GeoJSON polygons, 2dsphere index) to determine zone entry/exit server-side, rather than running all point-in-polygon logic in Turf on the app layer. Keep `@turf/turf` only for client-side helpers (distance, bearing). Cleaner and more efficient.
- **Smooth marker movement** with a small interpolation helper (`leaflet.marker.slideto` or a manual lerp between pings) so rakes glide between GPS points instead of teleporting — small effort, much better demo feel.
- **Optional — Next.js** to collapse the React frontend and the ingest/API server into one codebase. Use only if the team prefers it; Vite + Express is fine.

**Production note (hybrid):** real GPS/AVLS devices or the railway GPS feed push to an edge gateway at each site; the gateway forwards to the cloud (MQTT/REST). The simulator is swapped for the real feed with no dashboard changes.

---

## 2. Tech Stack

| Layer | PoC | Production (Hybrid) |
|-------|-----|---------------------|
| GPS source | Node simulator | Live GPS/AVLS feed, FOIS/railway API, MQTT from devices |
| Ingest | Express REST | Express + MQTT broker (e.g., EMQX/Mosquitto), edge gateway |
| Database | MongoDB 7 (time-series) | MongoDB Atlas time-series + replica set |
| Realtime | Socket.io | Socket.io / MQTT-over-WebSocket |
| Map | Leaflet + OpenStreetMap tiles + `leaflet.marker.slideto` (smoothing) | Leaflet/Mapbox, custom yard layouts |
| Geofencing | **MongoDB `$geoWithin`** (server-side) + Turf (client helpers) | Same |
| Backend | Node.js + Express (or **Next.js** API routes) | Node.js + Express, autoscaled |
| Frontend | React (Vite) + Tailwind + Recharts | Same, CDN-served |
| Auth | none (PoC) | JWT + RBAC |
| Containerization | Docker Compose | Docker + Kubernetes |

---

## 3. Packages Used

**Node/Express (API + simulator)**
- `express`, `cors`, `dotenv`
- `mongoose` — MongoDB ODM (time-series + geospatial)
- `socket.io` — live position push
- `@turf/turf` — geofence point-in-polygon, distance calculations
- `mqtt` (prod) — device/edge ingest
- `node-cron` — periodic TAT/idle recomputation

**React (dashboard)**
- `react`, `react-dom`, `vite`
- `leaflet`, `react-leaflet` — map + moving markers
- `leaflet.marker.slideto` — smooth marker interpolation between pings
- `socket.io-client`
- `recharts` — TAT/idle charts
- `tailwindcss`
- `date-fns`

---

## 4. Parameters (per project)

**Tracking parameters**
- Ping interval: 5–15 s (PoC); device-driven in prod.
- Geofences: yard/siding polygons; entry/exit triggers.
- TAT definition: time from rake entry (arrival) to exit (departure) of a yard.
- Idle definition: speed ≈ 0 for ≥ N minutes inside a zone.
- Delay threshold: actual dwell vs. expected/standard dwell per operation.

**Rake/operational parameters**
- Rake ID, material type, quantity, source/origin, ETA, status (inbound/loading/unloading/dispatched), priority score.
- Speed, heading, last-seen timestamp (staleness flag if no ping for X min).

**Scale parameters (prod planning)**
- Number of rakes tracked, ping volume/day, retention (raw pings vs. aggregated), number of zones.

---

## 5. Dashboard Details

- **Live map:** rakes as moving markers, color-coded by status; yard/siding geofences drawn.
- **KPI tiles:** active rakes, avg TAT (today vs. baseline), total idle time, rakes delayed.
- **Rake list / table:** each rake with material, source, ETA, current zone, dwell time, status, priority.
- **Alerts feed:** delays, excess idle, stale GPS (lost signal), bottleneck (multiple rakes queued in one zone).
- **TAT analytics:** TAT distribution (histogram), TAT trend over time, idle time by zone/yard.
- **Historical playback:** replay rake movements for a chosen time window.
- **Prioritization view:** suggested processing order based on ETA, material, and dwell.

---

## 6. Data to Collect

**Time-series (positions)**
- rakeId, lat, lng, speed, heading, timestamp.

**Computed (tat_events)**
- zone entry/exit timestamps, dwell time, idle time, delay vs. expected.

**Master data**
- Rake registry (material, quantity, source, ETA, priority).
- Zone/geofence definitions (yards, sidings, loading points).
- Standard/expected dwell times per operation (baseline for delay detection).

**Integration data (prod)**
- FOIS / SAP rake & consignment data, weighbridge load status, GPS/AVLS device feed.

---

## 7. Other Analytics (roadmap)

- **TAT optimization / bottleneck analysis** — identify which zones/operations cause the most idle time.
- **ETA prediction** — predict arrival/departure from movement patterns and current queue.
- **Intelligent prioritization engine** — auto-sequence rakes by ETA, material criticality, and congestion.
- **Congestion heatmap** — yards/sidings by occupancy and dwell.
- **Anomaly/derailment-risk cues** (ties to #21) — abnormal speed/position patterns near sidings.
- **Demurrage analytics** — flag rakes at risk of incurring railway demurrage charges.
- **Historical optimization** — recommend schedule changes from TAT history.

---

## 8. Mock Data Flow (PoC Demo)

```
1. GPS simulator emits pings for ~5 rakes along defined yard/siding routes:
   { rakeId:"RAKE-07", lat:.., lng:.., speed:12, timestamp:.. }
2. Ingest API stores ping in MongoDB (time-series) and runs geofence check ($geoWithin):
   - Rake crosses into "LOADING-YARD-1" -> open TAT timer (tat_event).
   - Speed ~0 for >5 min inside zone -> accumulate idle time.
3. API emits live position via Socket.io.
4. React dashboard:
   - Marker moves on the Leaflet map in real time.
   - KPI tiles update (active rakes, avg TAT, idle time).
   - Rake exits zone -> TAT computed, table + TAT histogram update.
   - Idle exceeds threshold -> delay alert appears in the feed.
```

**Mock data generator:** the simulator drives realistic routes and dwell so the live map, TAT/idle KPIs, alerts, and historical playback are all fully demonstrable without a real GPS feed — swap the emitter for the live feed in production with no other changes.
