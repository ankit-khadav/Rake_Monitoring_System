# Rake / GPS Live-Tracking — User Stories, Acceptance Criteria & Cursor Build Prompts

**Stack (locked):** React (Vite) + Tailwind + Leaflet (`react-leaflet`, `leaflet.marker.slideto`) + Recharts · Node.js + Express + Socket.io · MongoDB 7 (time-series + 2dsphere, `$geoWithin` geofencing) · Node GPS simulator · `@turf/turf` (client helpers).

---

## PART A — Epics, User Stories & Acceptance Criteria

### Epic E1 — Foundation & Infrastructure
**US-1.1** As a developer, I want the project scaffolded with an Express+Socket.io API, MongoDB, and a React frontend so the team can build on a consistent base.
- **AC1:** Given Node 20 and Docker, when I follow the README, then MongoDB runs, the API starts on `:5000` (REST + Socket.io), and the frontend on `:5173`.
- **AC2:** GET `/health` returns `{"status":"ok","db":"connected"}`.

### Epic E2 — GPS Ingest & Geofencing
**US-2.1** As the system, I want to receive and store GPS pings so rake positions are tracked over time.
- **AC1:** Given a POST of `{rakeId, lat, lng, speed, heading, timestamp}`, when received, then it is stored in a MongoDB time-series `positions` collection with a GeoJSON point and a 2dsphere index.
- **AC2:** The latest position per rake is queryable.

**US-2.2** As the system, I want to detect zone entry/exit so turnaround can be measured.
- **AC1:** Given zones defined as GeoJSON polygons, when a ping is ingested, then the server determines the containing zone via MongoDB `$geoWithin`.
- **AC2:** On entry to a zone, a `tat_event` opens (entry timestamp); on exit, it closes (computes dwell time).
- **AC3:** If a rake's speed ≈ 0 inside a zone for ≥ idle threshold, idle time accumulates on the open `tat_event`.

### Epic E3 — Real-time Tracking Dashboard
**US-3.1** As a traffic controller, I want to see rakes moving on a live map so I can monitor operations.
- **AC1:** The dashboard shows a Leaflet map with yard/siding geofences drawn and a marker per active rake.
- **AC2:** When a new ping arrives over Socket.io, the marker glides smoothly to the new position (interpolated, not teleporting).
- **AC3:** Markers are color-coded by status (inbound/loading/unloading/dispatched) and show rake info on click.
- **AC4:** A rake with no ping for > staleness threshold is visually flagged as "stale/lost signal".

### Epic E4 — TAT & Idle Analytics
**US-4.1** As a traffic manager, I want TAT and idle metrics so I can reduce turnaround time.
- **AC1:** KPI tiles show active rakes, average TAT (today vs baseline), total idle time, and count of delayed rakes.
- **AC2:** A rake table lists each rake with material, source, ETA, current zone, dwell time, status, and priority.
- **AC3:** Charts show TAT distribution (histogram) and idle time by zone.
- **AC4:** A rake exceeding expected dwell or idle threshold raises a delay alert in a live alerts feed.

### Epic E5 — Historical Playback & Demo Readiness
**US-5.1** As a traffic analyst, I want to replay movements for a time window so I can review past operations.
- **AC1:** Selecting a time range replays stored positions on the map at adjustable speed.

**US-5.2** As a demo presenter, I want a GPS simulator so the whole system is demonstrable without real hardware.
- **AC1:** Running the simulator drives ~5 rakes along defined routes through the yards, producing live map movement, TAT/idle KPIs, and delay alerts. Swapping to a real feed requires no dashboard changes.

---

## PART B — Cursor Build Prompts (sequential, copy-paste)

> Paste into Cursor **in order**. Each is self-contained; later prompts assume earlier ones completed. Run the stated verification after each.

### Prompt 0 — Repository scaffold
```
Create a monorepo named "rake-tracking" with this structure and nothing else yet:

rake-tracking/
  api/            # Node.js + Express + Socket.io backend
  web/            # React + Vite + Tailwind + Leaflet frontend
  simulator/      # Node GPS ping simulator
  docker-compose.yml   # MongoDB only
  README.md
  .gitignore

Requirements:
- Node target: 20. TypeScript in api and web; simulator can be a single TS file run with tsx.
- docker-compose.yml defines one service: mongo (mongo:7) on 27017 with named volume "rake_mongo_data".
- .gitignore covers node_modules, dist, .env.
- README.md placeholder sections: Overview, Prerequisites, Setup, Run, Demo, Configuration.
Do not add application code yet. Show me the final tree.
```

### Prompt 1 — Backend foundation (Express + Socket.io + Mongo)
```
In rake-tracking/api, set up a TypeScript Express server with Socket.io and a MongoDB connection.

1. package.json (type: module); install: express, cors, dotenv, socket.io, mongodb, zod; devDeps: typescript, tsx, @types/express, @types/node, @types/cors.
2. tsconfig.json (NodeNext, strict).
3. src/config.ts reads .env: MONGO_URI (default mongodb://localhost:27017), DB_NAME (default rake), PORT (default 5000), IDLE_SECONDS (default 300), STALE_SECONDS (default 120), SPEED_IDLE_KMH (default 1).
4. src/db.ts: connect with the mongodb driver; on startup create the time-series collection "positions" (timeField "timestamp", metaField "rakeId") if absent, plus a 2dsphere index on positions.location; create collections "rakes", "zones", "tat_events".
5. src/index.ts: Express + an http server with Socket.io (CORS to http://localhost:5173); GET /health -> {"status":"ok","db":"connected"}.
6. Add .env.example and README api Setup/Run.

Verify: `docker compose up -d mongo` then `npm run dev` -> GET /health returns ok+connected, and Mongo shows the positions time-series collection.
```

### Prompt 2 — Domain model, zones, and seed master data
```
In rake-tracking/api/src, define the data model and seed master/reference data.

1. src/types.ts (Zod + TS): 
   - Ping { rakeId: string, lat: number, lng: number, speed: number, heading?: number, timestamp: ISO date }
   - Rake { rakeId, material, quantity, source, eta: ISO date, status: "inbound"|"loading"|"unloading"|"dispatched", priority: number }
   - Zone { zoneId, name, polygon: GeoJSON Polygon, expectedDwellMinutes: number }
   - TatEvent { rakeId, zoneId, entryAt, exitAt?, dwellSeconds?, idleSeconds, delayed: boolean }
2. src/seed.ts (run via `npm run seed`): insert ~3 zones as GeoJSON polygons (e.g., LOADING-YARD-1, SIDING-A, DISPATCH-YARD) around a small coordinate area, each with expectedDwellMinutes; insert ~5 rakes with varied material/source/eta/status/priority. Print summary.
3. Add a 2dsphere index on zones.polygon.

Verify: after `npm run seed`, Mongo has 3 zones and 5 rakes; a test query with $geoWithin returns the correct zone for a point inside LOADING-YARD-1.
```

### Prompt 3 — Ingest pipeline (geofencing + TAT/idle state machine)
```
In rake-tracking/api/src, implement GPS ingest with geofencing and TAT/idle computation.

1. src/services/geofence.ts: zoneForPoint(lat,lng) -> queries zones with $geoWithin ($geometry point) and returns the matching zoneId or null.
2. src/services/tracking.ts: ingest(ping) that:
   - Validates with Zod; stores the ping in positions (with location: {type:"Point", coordinates:[lng,lat]}).
   - Resolves current zone via geofence.
   - Maintains tat_events: if the rake entered a new zone, close the previous open event (set exitAt + dwellSeconds) and open a new one; if speed <= SPEED_IDLE_KMH inside a zone, increment idleSeconds on the open event; mark delayed=true when dwell exceeds the zone's expectedDwellMinutes.
   - Updates a "latest position" cache/collection per rake.
   - Returns an enriched event { rakeId, lat, lng, speed, heading, zoneId, status, dwellSeconds, idleSeconds, delayed, stale:false }.
3. src/routes/ingest.ts: POST /ingest -> calls tracking.ingest, then emits the enriched event on Socket.io channel "position". Returns 200.
4. A periodic job (every 30s) marks rakes with no ping for > STALE_SECONDS as stale and emits a "stale" event.

Verify: POST a sequence of pings moving into LOADING-YARD-1, staying (speed 0), then leaving -> a tat_event opens, idleSeconds grows, then closes with a dwellSeconds; Socket.io emits each enriched event.
```

### Prompt 4 — Query & analytics API
```
In rake-tracking/api/src, add REST endpoints for the dashboard.

Endpoints:
- GET /rakes -> all rakes with their latest position, current zone, dwell, status, priority, stale flag.
- GET /zones -> zones as GeoJSON (for drawing on the map).
- GET /kpis -> { activeRakes, avgTatSeconds (today), baselineTatSeconds, totalIdleSeconds, delayedCount }.
- GET /analytics/tat-distribution -> buckets of completed TAT durations (for histogram).
- GET /analytics/idle-by-zone -> [{ zoneId, idleSeconds }].
- GET /positions?rakeId=&start=&end= -> ordered positions for historical playback.
- GET /alerts -> recent delay/idle/stale alerts.
Use aggregation pipelines over tat_events and positions.

Verify: with seeded data + a few ingested pings, each endpoint returns well-formed JSON; /kpis reflects the open/closed tat_events.
```

### Prompt 5 — GPS simulator
```
In rake-tracking/simulator, create a Node + TypeScript simulator (run with tsx).

It must:
- Read API base URL from env (default http://localhost:5000) and a tick interval (default 3s).
- Define routes (arrays of lat/lng waypoints) that pass through the seeded zones (LOADING-YARD-1, SIDING-A, DISPATCH-YARD), matching the seeded coordinate area.
- Drive ~5 rakes (matching seeded rakeIds) along their routes, interpolating between waypoints; occasionally dwell (speed ~0) inside a yard to generate idle/TAT; vary speed/heading realistically.
- POST each tick's ping to /ingest for every rake.
- Log a compact status line per tick.

Add a README "Demo" note: start mongo, seed, run api, run simulator, open web.

Verify: running the simulator produces a steady stream of /ingest calls; the API emits "position" events and tat_events form as rakes pass through zones.
```

### Prompt 6 — Frontend scaffold & realtime client
```
In rake-tracking/web, create a React + Vite + TypeScript app with Tailwind, Leaflet, and a Socket.io client.

1. Init Vite react-ts; install + configure tailwindcss; install leaflet, react-leaflet, leaflet.marker.slideto, socket.io-client, @turf/turf, recharts, axios, date-fns. Import Leaflet CSS.
2. src/api.ts: axios functions for /rakes, /zones, /kpis, /analytics/*, /positions, /alerts; and a socket helper connecting to http://localhost:5000 exposing onPosition(cb), onStale(cb) with auto-reconnect.
3. App shell: top bar "Rake Live Tracking", a layout with a large map area, a right sidebar (KPIs + alerts), and a bottom panel (rake table + charts). Tabs: "Live" and "Playback".
4. README web Setup/Run.

Verify: `npm run dev` serves the shell at :5173 with Leaflet map tiles visible and no console errors.
```

### Prompt 7 — Live map with smooth markers & geofences
```
In rake-tracking/web/src, build the live map.

1. On load, GET /zones and draw each polygon on the Leaflet map (labeled, semi-transparent fill).
2. GET /rakes to place an initial marker per rake at its latest position; color by status; popup shows rakeId, material, source, ETA, current zone, dwell, status, priority.
3. Subscribe to onPosition: when a rake's position updates, move its marker smoothly using leaflet.marker.slideto (slide over ~ the tick interval) so it glides rather than jumps; update the popup data.
4. onStale (or stale flag): render stale rakes with a distinct (greyed/pulsing) marker style.
5. Auto-fit map bounds to the zones on first load.

Verify: with the simulator running, rakes glide along routes through the drawn yards; clicking a marker shows live details; a rake that stops pinging turns stale.
```

### Prompt 8 — KPIs, rake table, analytics & alerts
```
In rake-tracking/web/src, build the analytics panels fed by REST + realtime.

1. KpiTiles: active rakes, avg TAT (today) vs baseline, total idle time, delayed count — from /kpis, refreshed every 15s and nudged by realtime events.
2. RakeTable: rows from /rakes (material, source, ETA, current zone, dwell time, status, priority, stale badge); sortable by dwell/priority; updates as positions arrive.
3. Charts (recharts): TAT distribution histogram from /analytics/tat-distribution; idle-by-zone bar from /analytics/idle-by-zone.
4. AlertsFeed: live list from onPosition (delayed=true) and onStale, plus initial /alerts; each item shows time, rakeId, zone, and reason (delay/excess idle/lost signal). Newest on top.

Verify: as the simulator drives rakes (with deliberate dwells), KPIs update, the table reflects current dwell, charts populate, and delay/idle/stale alerts appear live.
```

### Prompt 9 — Historical playback
```
In rake-tracking/web/src, build the Playback tab.

1. A time-range picker; on apply, GET /positions for the range (all rakes or a selected rake).
2. A playback controller (play/pause, speed 1x/2x/5x, scrubber) that animates markers along the fetched positions on the same map, drawing trails (polylines).
Reuse the zone layer from the live map.

Verify: selecting a past window replays rake movements smoothly with working play/pause/speed controls.
```

### Prompt 10 — Docker, polish & final README
```
Finalize the project.

1. Add api/Dockerfile (node:20-slim) and extend docker-compose.yml with an "api" service (depends_on mongo, env for MONGO_URI/PORT). Keep mongo. Simulator stays a local script.
2. Ensure Socket.io CORS, env handling, the staleness job, and graceful shutdown are correct.
3. Complete README: Overview, Prerequisites (Node 20, Docker), Setup (docker compose up -d mongo, npm install in api+web+simulator, npm run seed), Run (api dev, web dev, simulator), Demo (seed -> run api -> run simulator -> open web), Configuration table (MONGO_URI, DB_NAME, PORT, IDLE_SECONDS, STALE_SECONDS, SPEED_IDLE_KMH).
4. Document that swapping the simulator for a real GPS feed only requires POSTing real pings to /ingest — no dashboard changes.

Verify: a new developer goes from clone to live, moving rakes on the map with populated KPIs/alerts following only the README.
```

---

### Build order recap
0 scaffold → 1 Express+Socket.io+Mongo → 2 model/zones/seed → 3 ingest/geofence/TAT → 4 query+analytics API → 5 simulator → 6 frontend shell → 7 live map → 8 KPIs/table/alerts → 9 playback → 10 docker/README.
