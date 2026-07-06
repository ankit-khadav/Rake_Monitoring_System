import 'dotenv/config';

const API_URL          = process.env.API_URL          ?? 'http://localhost:5000/api/ingest';
const PING_INTERVAL_MS = Number(process.env.PING_INTERVAL_MS ?? '3000');

// Multiplier applied to every transit speed so rakes move faster / more visibly.
const SPEED_FACTOR = 2.7;

// ---------------------------------------------------------------------------
// Waypoint definition
// zoneName = present only at zone centres; triggers a fresh random dwell each visit
// ---------------------------------------------------------------------------
interface Waypoint {
  lat:       number;
  lng:       number;
  speedKmh:  number;
  zoneName?: string;   // if set → rake dwells here (random ticks from dwellMin/Max)
  dwellMin?: number;
  dwellMax?: number;
}

// ---------------------------------------------------------------------------
// Transit path library — every zone-to-zone corridor defined separately.
// Having distinct corridors means different rakes take visually distinct paths.
// ---------------------------------------------------------------------------
type Path = { lat: number; lng: number; speedKmh: number }[];

const T: Record<string, Path> = {

  // Realistic railway shunting speeds: 5–10 km/h (like Zomato GPS, slow & visible)
  // LOADING-YARD-1 → SIDING-A
  'LY→SA': [
    { lat: 21.1480, lng: 79.0906, speedKmh: 7 },
    { lat: 21.1498, lng: 79.0928, speedKmh: 9 },
  ],

  // SIDING-A → DISPATCH-YARD
  'SA→DY': [
    { lat: 21.1542, lng: 79.0972, speedKmh: 8 },
    { lat: 21.1502, lng: 79.1012, speedKmh: 10 },
    { lat: 21.1402, lng: 79.0998, speedKmh: 8 },
  ],

  // DISPATCH-YARD → LOADING-YARD-1 (long return loop)
  'DY→LY': [
    { lat: 21.1358, lng: 79.1042, speedKmh: 8 },
    { lat: 21.1305, lng: 79.0960, speedKmh: 12 },
    { lat: 21.1315, lng: 79.0820, speedKmh: 14 },
    { lat: 21.1380, lng: 79.0748, speedKmh: 12 },
    { lat: 21.1422, lng: 79.0818, speedKmh: 10 },
    { lat: 21.1436, lng: 79.0858, speedKmh: 8 },
  ],

  // LOADING-YARD-1 → DISPATCH-YARD (direct east)
  'LY→DY': [
    { lat: 21.1480, lng: 79.0906, speedKmh: 7 },
    { lat: 21.1505, lng: 79.1014, speedKmh: 10 },
    { lat: 21.1422, lng: 79.1030, speedKmh: 9 },
    { lat: 21.1402, lng: 79.0998, speedKmh: 8 },
  ],

  // DISPATCH-YARD → SIDING-A
  'DY→SA': [
    { lat: 21.1358, lng: 79.1042, speedKmh: 8 },
    { lat: 21.1422, lng: 79.1014, speedKmh: 10 },
    { lat: 21.1498, lng: 79.0928, speedKmh: 9 },
  ],

  // SIDING-A → LOADING-YARD-1
  'SA→LY': [
    { lat: 21.1542, lng: 79.0972, speedKmh: 8 },
    { lat: 21.1480, lng: 79.0906, speedKmh: 8 },
    { lat: 21.1436, lng: 79.0858, speedKmh: 7 },
  ],
};

// Zone centre waypoints (dwell happens here with random tick range).
// Shorter dwells so rakes spend more of their cycle MOVING, not parked.
// Normal dwell 12-26 ticks × 8s ≈ 1.6–3.5 real min (well under the 8-min delay limit).
const ZONE_CTR: Record<string, Waypoint> = {
  LY: { lat: 21.1458, lng: 79.0882, speedKmh: 5, zoneName: 'LY', dwellMin: 14, dwellMax: 26 },
  SA: { lat: 21.1520, lng: 79.0950, speedKmh: 5, zoneName: 'SA', dwellMin: 12, dwellMax: 22 },
  DY: { lat: 21.1380, lng: 79.1020, speedKmh: 5, zoneName: 'DY', dwellMin: 14, dwellMax: 24 },
};

// RAKE-06: dwell just over the 60-tick (8-min) limit → flagged delayed without
// skewing the average. 63-74 ticks × 8s ≈ 8.4-9.9 min.
const ZONE_CTR_06_LY: Waypoint = { ...ZONE_CTR.LY, dwellMin: 63, dwellMax: 74 };

// RAKE-03: dwell just over the limit → delayed. 62-72 ticks × 8s ≈ 8.3-9.6 min.
const ZONE_CTR_03_DY: Waypoint = { ...ZONE_CTR.DY, dwellMin: 62, dwellMax: 72 };

// ---------------------------------------------------------------------------
// Route builder — concatenates zone centres + transit paths for a given sequence
// ---------------------------------------------------------------------------
function buildRoute(seq: string[], overrides: Record<string, Waypoint> = {}): Waypoint[] {
  const wps: Waypoint[] = [];
  for (let i = 0; i < seq.length; i++) {
    const cur  = seq[i];
    const next = seq[(i + 1) % seq.length];
    wps.push(overrides[cur] ?? ZONE_CTR[cur]);                  // zone centre
    (T[`${cur}→${next}`] ?? []).forEach(p => wps.push({ ...p })); // transit
  }
  return wps;
}

// ---------------------------------------------------------------------------
// Six independent routes — different zone visit orders + distinct transit paths.
// After the first loop the random dwell times drift them apart permanently.
// ---------------------------------------------------------------------------
const ROUTES: Record<string, Waypoint[]> = {
  'RAKE-01': buildRoute(['LY', 'SA', 'DY']),
  'RAKE-02': buildRoute(['SA', 'DY', 'LY']),
  'RAKE-03': buildRoute(['DY', 'LY', 'SA'], { DY: ZONE_CTR_03_DY }),  // second delay rake
  'RAKE-04': buildRoute(['LY', 'DY', 'SA']),
  'RAKE-05': buildRoute(['DY', 'SA', 'LY']),
  'RAKE-06': buildRoute(['LY', 'SA', 'DY'], { LY: ZONE_CTR_06_LY }),  // delay trigger
};

// ---------------------------------------------------------------------------
// Rake state
// ---------------------------------------------------------------------------
interface RakeState {
  rakeId:    string;
  route:     Waypoint[];
  curWpIdx:  number;
  nxtWpIdx:  number;
  progress:  number;
  dwellLeft: number;
  lat:       number;
  lng:       number;
  speed:     number;
  heading:   number;
}

// Geo helpers
function haversineKm(la1: number, lo1: number, la2: number, lo2: number): number {
  const R = 6371, r = (d: number) => d * Math.PI / 180;
  const a = Math.sin(r(la2 - la1) / 2) ** 2 +
    Math.cos(r(la1)) * Math.cos(r(la2)) * Math.sin(r(lo2 - lo1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function bearing(la1: number, lo1: number, la2: number, lo2: number): number {
  const r = (d: number) => d * Math.PI / 180, dlo = r(lo2 - lo1);
  return (Math.atan2(Math.sin(dlo) * Math.cos(r(la2)),
    Math.cos(r(la1)) * Math.sin(r(la2)) - Math.sin(r(la1)) * Math.cos(r(la2)) * Math.cos(dlo)
  ) * 180 / Math.PI + 360) % 360;
}
function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// ---------------------------------------------------------------------------
// Staggered start positions — each rake begins mid-route so we see movement
// across all zones from tick 1, not all rakes bunched at the same waypoint.
// ---------------------------------------------------------------------------
// Index 0 = a zone centre (starts parked); index 1 = first transit waypoint
// (starts MOVING). Normal rakes start mid-transit so the map is dynamic from
// tick 1; the two delay rakes start in their zone (they are meant to sit).
const START_IDX: Record<string, number> = {
  'RAKE-01': 1,  // in transit — moving
  'RAKE-02': 1,  // in transit — moving
  'RAKE-03': 0,  // at DISPATCH-YARD (long dwell / delay rake)
  'RAKE-04': 1,  // in transit — moving
  'RAKE-05': 1,  // in transit — moving
  'RAKE-06': 0,  // at LOADING-YARD-1 (long dwell / delay rake)
};

function initState(rakeId: string): RakeState {
  const route  = ROUTES[rakeId];
  const idx    = START_IDX[rakeId] ?? 0;
  const cur    = route[idx];
  const nxtIdx = (idx + 1) % route.length;
  const nxt    = route[nxtIdx];
  // Give each rake a different random initial dwell so they immediately diverge
  const initDwell = cur.dwellMin != null
    ? randInt(cur.dwellMin, cur.dwellMax!)
    : 0;
  return {
    rakeId, route,
    curWpIdx: idx, nxtWpIdx: nxtIdx,
    progress: 0, dwellLeft: initDwell,
    lat: cur.lat, lng: cur.lng, speed: 0,
    heading: bearing(cur.lat, cur.lng, nxt.lat, nxt.lng),
  };
}

// ---------------------------------------------------------------------------
// Advance — moves one tick forward.
// Zone centres get a FRESH RANDOM dwell each arrival → breaks the loop visually.
// ---------------------------------------------------------------------------
function advance(state: RakeState): void {
  const cur = state.route[state.curWpIdx];
  const nxt = state.route[state.nxtWpIdx];

  // ── Dwelling ───────────────────────────────────────────────────
  if (state.dwellLeft > 0) {
    state.dwellLeft--;
    state.lat   = cur.lat + (Math.random() - 0.5) * 0.00008;
    state.lng   = cur.lng + (Math.random() - 0.5) * 0.00008;
    state.speed = 0.1 + Math.random() * 0.2;
    return;
  }

  // ── Moving ─────────────────────────────────────────────────────
  // SPEED_FACTOR scales all transit speeds up so rakes visibly move faster
  // across the map and spend less time between yards.
  const tgtSpeed = Math.max(1, nxt.speedKmh * SPEED_FACTOR + (Math.random() - 0.5) * 4);
  const segKm    = haversineKm(cur.lat, cur.lng, nxt.lat, nxt.lng);
  const step     = segKm > 0 ? (tgtSpeed * (PING_INTERVAL_MS / 3_600_000)) / segKm : 1;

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

    // If this waypoint is a zone centre → generate a fresh random dwell
    // This is what prevents the "video loop" effect — timing diverges each cycle
    if (nxt.zoneName != null && nxt.dwellMin != null && nxt.dwellMax != null) {
      state.dwellLeft = randInt(nxt.dwellMin, nxt.dwellMax);
      state.speed     = 0;
    } else {
      state.dwellLeft = 0;
    }
  } else {
    state.lat = cur.lat + (nxt.lat - cur.lat) * state.progress;
    state.lng = cur.lng + (nxt.lng - cur.lng) * state.progress;
  }
}

// ---------------------------------------------------------------------------
// Zone label for status line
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
async function postPing(s: RakeState, ts: string): Promise<boolean> {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rakeId:  s.rakeId,
        lat:     parseFloat(s.lat.toFixed(7)),
        lng:     parseFloat(s.lng.toFixed(7)),
        speed:   parseFloat(s.speed.toFixed(1)),
        heading: parseFloat(s.heading.toFixed(1)),
        timestamp: ts,
      }),
    });
    return res.ok;
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// Status line
// ---------------------------------------------------------------------------
function statusLine(states: RakeState[], tick: number): string {
  const cols = states.map(s => {
    const zone  = zoneLabel(s.lat, s.lng).trimEnd();
    const dwell = s.dwellLeft > 0 ? `[dwell=${s.dwellLeft}t]` : '';
    return `${s.rakeId}:${zone}@${s.speed.toFixed(0)}km/h${dwell}`;
  });
  return `[t=${String(tick).padStart(4, '0')}] ${cols.join('  ')}`;
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
async function run(): Promise<void> {
  const states = Object.keys(ROUTES).map(initState);
  let tick = 0;

  process.stdout.write(
    `Simulator → ${API_URL}  interval=${PING_INTERVAL_MS}ms\n` +
    `6 rakes · each with its own zone sequence · random dwell per visit\n\n`
  );

  process.on('SIGINT', () => { process.stdout.write('\nStopped.\n'); process.exit(0); });

  const loop = async (): Promise<void> => {
    tick++;
    const ts = new Date().toISOString();
    const oks = await Promise.all(states.map(async s => { advance(s); return postPing(s, ts); }));
    const fails = oks.filter(ok => !ok).length;
    const warn  = fails > 0 ? `  ⚠ ${fails}/${oks.length} failed` : '';
    process.stdout.write(`\r${statusLine(states, tick)}${warn}   `);
    setTimeout(loop, PING_INTERVAL_MS);
  };

  await loop();
}

run();
