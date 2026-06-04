import 'dotenv/config';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const API_URL          = process.env.API_URL          ?? 'http://localhost:5000/api/ingest';
const PING_INTERVAL_MS = Number(process.env.PING_INTERVAL_MS ?? '3000');

// ---------------------------------------------------------------------------
// Route — 14 waypoints looping through all 3 seeded zones.
// Coordinates match the polygons in seed.ts exactly.
//
// Zone bounding boxes (from seed):
//   LOADING-YARD-1  lat [21.1438–21.1478]  lng [79.0862–79.0902]
//   SIDING-A        lat [21.1500–21.1540]  lng [79.0930–79.0970]
//   DISPATCH-YARD   lat [21.1360–21.1400]  lng [79.1000–79.1040]
// ---------------------------------------------------------------------------
interface Waypoint {
  lat: number;
  lng: number;
  speedKmh: number;    // target speed when arriving here
  dwellTicks?: number; // ticks to stay (speed ≈ 0) — generates idle time
}

const ROUTE: Waypoint[] = [
  { lat: 21.1380, lng: 79.0750, speedKmh: 30 },                  // 0  western start
  { lat: 21.1420, lng: 79.0820, speedKmh: 28 },                  // 1  approach
  { lat: 21.1436, lng: 79.0858, speedKmh: 15 },                  // 2  LOADING-YARD-1 entry
  { lat: 21.1458, lng: 79.0882, speedKmh: 5,  dwellTicks: 6 },   // 3  LOADING-YARD-1 ← dwell
  { lat: 21.1480, lng: 79.0906, speedKmh: 12 },                  // 4  LOADING-YARD-1 exit
  { lat: 21.1498, lng: 79.0928, speedKmh: 18 },                  // 5  SIDING-A entry
  { lat: 21.1520, lng: 79.0950, speedKmh: 5,  dwellTicks: 4 },   // 6  SIDING-A ← dwell
  { lat: 21.1542, lng: 79.0972, speedKmh: 15 },                  // 7  SIDING-A exit
  { lat: 21.1502, lng: 79.1012, speedKmh: 22 },                  // 8  south-east transition
  { lat: 21.1402, lng: 79.0998, speedKmh: 15 },                  // 9  DISPATCH-YARD entry
  { lat: 21.1380, lng: 79.1020, speedKmh: 5,  dwellTicks: 5 },   // 10 DISPATCH-YARD ← dwell
  { lat: 21.1358, lng: 79.1042, speedKmh: 15 },                  // 11 DISPATCH-YARD exit
  { lat: 21.1305, lng: 79.0960, speedKmh: 28 },                  // 12 loop return SW
  { lat: 21.1325, lng: 79.0800, speedKmh: 30 },                  // 13 returning west
  // back to 0 →
];

// ---------------------------------------------------------------------------
// Rake state
// ---------------------------------------------------------------------------
interface RakeState {
  rakeId: string;
  route: Waypoint[];  // which route this rake follows (allows per-rake variants)
  curWpIdx: number;   // waypoint we are AT or moving FROM
  nxtWpIdx: number;   // waypoint we are heading TO
  progress: number;   // 0–1 between cur and nxt
  dwellLeft: number;  // ticks remaining while dwelling at cur
  lat: number;
  lng: number;
  speed: number;
  heading: number;
}

// RAKE-06 uses the same waypoints but dwells 100 ticks at LOADING-YARD-1
// → triggers deliberate delay alerts (100×3s = 5 min > 3-min threshold)
const ROUTE_06: Waypoint[] = ROUTE.map((wp, i) =>
  i === 3 ? { ...wp, dwellTicks: 100 } : wp
);

// Stagger 6 rakes — RAKE-06 starts at index 0 so it enters LOADING-YARD-1 quickly
const RAKE_STARTS: Array<{ rakeId: string; startIdx: number; route?: Waypoint[] }> = [
  { rakeId: 'RAKE-01', startIdx: 0  },
  { rakeId: 'RAKE-02', startIdx: 3  },
  { rakeId: 'RAKE-03', startIdx: 6  },
  { rakeId: 'RAKE-04', startIdx: 10 },
  { rakeId: 'RAKE-05', startIdx: 12 },
  { rakeId: 'RAKE-06', startIdx: 1, route: ROUTE_06 }, // deliberate 5-min dwell → delay demo
];

// ---------------------------------------------------------------------------
// Geo helpers
// ---------------------------------------------------------------------------
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R    = 6371;
  const toR  = (d: number) => d * Math.PI / 180;
  const dLat = toR(lat2 - lat1);
  const dLng = toR(lng2 - lng1);
  const a    = Math.sin(dLat / 2) ** 2
    + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toR  = (d: number) => d * Math.PI / 180;
  const dLng = toR(lng2 - lng1);
  const y    = Math.sin(dLng) * Math.cos(toR(lat2));
  const x    = Math.cos(toR(lat1)) * Math.sin(toR(lat2))
    - Math.sin(toR(lat1)) * Math.cos(toR(lat2)) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// ---------------------------------------------------------------------------
// State helpers
// ---------------------------------------------------------------------------
function initState(rakeId: string, startIdx: number, route: Waypoint[] = ROUTE): RakeState {
  const cur    = route[startIdx];
  const nxtIdx = (startIdx + 1) % route.length;
  const nxt    = route[nxtIdx];
  return {
    rakeId,
    route,
    curWpIdx:  startIdx,
    nxtWpIdx:  nxtIdx,
    progress:  0,
    dwellLeft: cur.dwellTicks ?? 0,
    lat:       cur.lat,
    lng:       cur.lng,
    speed:     0,
    heading:   bearing(cur.lat, cur.lng, nxt.lat, nxt.lng),
  };
}

function advance(state: RakeState): void {
  const cur = state.route[state.curWpIdx];
  const nxt = state.route[state.nxtWpIdx];

  // --- Dwelling ---
  if (state.dwellLeft > 0) {
    state.dwellLeft -= 1;
    // micro-jitter so GPS is never perfectly static
    state.lat   = cur.lat + (Math.random() - 0.5) * 0.0001;
    state.lng   = cur.lng + (Math.random() - 0.5) * 0.0001;
    state.speed = 0.2 + Math.random() * 0.3;
    return;
  }

  // --- Moving ---
  const tgtSpeed = Math.max(1, nxt.speedKmh + (Math.random() - 0.5) * 3);
  const segKm    = haversineKm(cur.lat, cur.lng, nxt.lat, nxt.lng);
  const step     = segKm > 0
    ? (tgtSpeed * (PING_INTERVAL_MS / 3_600_000)) / segKm
    : 1;

  state.progress += step;
  state.speed     = tgtSpeed;
  state.heading   = bearing(cur.lat, cur.lng, nxt.lat, nxt.lng);

  if (state.progress >= 1) {
    // Arrived at nxt
    state.lat      = nxt.lat;
    state.lng      = nxt.lng;
    state.progress = 0;
    state.curWpIdx = state.nxtWpIdx;
    state.nxtWpIdx = (state.nxtWpIdx + 1) % state.route.length;
    state.dwellLeft = nxt.dwellTicks ?? 0;
    if (state.dwellLeft > 0) state.speed = 0;
  } else {
    state.lat = cur.lat + (nxt.lat - cur.lat) * state.progress;
    state.lng = cur.lng + (nxt.lng - cur.lng) * state.progress;
  }
}

// ---------------------------------------------------------------------------
// Zone label for status line (mirrors seed.ts polygon bounding boxes)
// ---------------------------------------------------------------------------
function zoneLabel(lat: number, lng: number): string {
  if (lat >= 21.1438 && lat <= 21.1478 && lng >= 79.0862 && lng <= 79.0902) return 'LOADING-YARD-1';
  if (lat >= 21.1500 && lat <= 21.1540 && lng >= 79.0930 && lng <= 79.0970) return 'SIDING-A     ';
  if (lat >= 21.1360 && lat <= 21.1400 && lng >= 79.1000 && lng <= 79.1040) return 'DISPATCH-YARD';
  return 'transit      ';
}

// ---------------------------------------------------------------------------
// HTTP ingest
// ---------------------------------------------------------------------------
async function postPing(s: RakeState, timestamp: string): Promise<boolean> {
  try {
    const res = await fetch(API_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rakeId:    s.rakeId,
        lat:       parseFloat(s.lat.toFixed(7)),
        lng:       parseFloat(s.lng.toFixed(7)),
        speed:     parseFloat(s.speed.toFixed(1)),
        heading:   parseFloat(s.heading.toFixed(1)),
        timestamp,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Compact status line  (overwrites same terminal line each tick)
// ---------------------------------------------------------------------------
function statusLine(states: RakeState[], tick: number): string {
  const cols = states.map(s => {
    const zone  = zoneLabel(s.lat, s.lng).trimEnd();
    const idle  = s.dwellLeft > 0 ? `[dwell=${s.dwellLeft}t]` : '';
    return `${s.rakeId}:${zone}@${s.speed.toFixed(0)}km/h${idle}`;
  });
  return `[t=${String(tick).padStart(4, '0')}] ${cols.join('  ')}`;
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
async function run(): Promise<void> {
  const states = RAKE_STARTS.map(r => initState(r.rakeId, r.startIdx, r.route));
  let tick     = 0;

  process.stdout.write(
    `Simulator → ${API_URL}  interval=${PING_INTERVAL_MS}ms\n` +
    `Route: west → LOADING-YARD-1(dwell) → SIDING-A(dwell) → DISPATCH-YARD(dwell) → loop\n\n`
  );

  process.on('SIGINT', () => {
    process.stdout.write('\nSimulator stopped.\n');
    process.exit(0);
  });

  const loop = async (): Promise<void> => {
    tick++;
    const ts = new Date().toISOString();

    const oks = await Promise.all(
      states.map(async s => { advance(s); return postPing(s, ts); })
    );

    const failCount = oks.filter(ok => !ok).length;
    const warn      = failCount > 0 ? `  ⚠ ${failCount}/${oks.length} failed` : '';
    process.stdout.write(`\r${statusLine(states, tick)}${warn}   `);

    setTimeout(loop, PING_INTERVAL_MS);
  };

  await loop();
}

run();
