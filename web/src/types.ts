export interface Rake {
  rakeId: string;
  material: string;
  quantity: number;
  source: string;
  eta: string;
  status: 'inbound' | 'loading' | 'unloading' | 'dispatched';
  priority: number;
  lat: number | null;
  lng: number | null;
  speed: number | null;
  heading: number | null;
  lastSeenAt: string | null;
  zoneId: string | null;
  zoneEntryAt: string | null;
  dwellSeconds: number;
  idleSeconds: number;
  is_delayed: number; // MySQL TINYINT(1): 0 | 1
  stale: number;     // MySQL TINYINT(1): 0 | 1
}

export interface ZoneFeature {
  type: 'Feature';
  properties: {
    zoneId: string;
    expectedDwellMinutes: number;
  };
  geometry: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

export interface ZoneFeatureCollection {
  type: 'FeatureCollection';
  features: ZoneFeature[];
}

export interface KPIs {
  activeRakes: number;
  avgTatSeconds: number;
  baselineTatSeconds: number;
  totalIdleSeconds: number;
  delayedCount: number;
}

export interface TatBucket {
  bucket: string;
  count: number;
}

export interface IdleByZone {
  zoneId: string;
  idleSeconds: number;
}

export interface Position {
  rakeId: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number | null;
  timestamp: string;
}

export type AlertType = 'delay' | 'idle' | 'stale';

// Unified alert item — used for both REST-fetched and live socket alerts
export interface AlertItem {
  id:           string;
  type:         AlertType;
  rakeId:       string;
  zoneId:       string | null;
  timestamp:    string;          // ISO string
  valueSeconds?: number;
  reason:       string;
  isLive:       boolean;         // true = arrived via Socket.io
  lat?:         number | null;   // GPS position when alert fired
  lng?:         number | null;
}

export interface Alert {
  type: AlertType;
  rakeId: string;
  zoneId: string | null;
  timestamp: string;
  valueSeconds: number;
  eventStatus: string;
}

// Socket.io events
export interface PositionEvent {
  rakeId: string;
  lat: number;
  lng: number;
  speed: number;
  heading?: number;
  zoneId: string | null;
  status: Rake['status'];
  dwellSeconds: number;
  idleSeconds: number;
  delayed: boolean;
  stale: false;
}

export interface ActivityEvent {
  ts:         string;
  type:       'zone_entry' | 'zone_exit' | 'delay' | 'stale';
  rakeId:     string;
  zoneId:     string | null;
  detail:     string;
  lat?:       number | null;
  lng?:       number | null;
  dwell?:     number;      // seconds — only on zone_exit
  wasDelayed?: boolean;    // only on zone_exit
}

// Zone entry/exit event from tat_events (used in Evidence/Playback)
export interface ZoneEvent {
  id:           number;
  rakeId:       string;
  zoneName:     string;
  entryAt:      string;
  exitAt:       string | null;
  dwellSeconds: number | null;
  idleSeconds:  number | null;
  isDelayed:    number;  // 0 | 1
  material:     string | null;
  source:       string | null;
  priority:     number | null;
}

export interface RakeSummary {
  rakeId:        string;
  material:      string | null;
  source:        string | null;
  visits:        number;
  avgDwellSecs:  number;
  maxDwellSecs:  number;
  delayedVisits: number;
  totalIdleSecs: number;
}

export interface EventsResponse {
  events:  ZoneEvent[];
  summary: RakeSummary[];
}

export interface StaleEvent {
  rakeId: string;
  stale: true;
  secsSinceLastPing: number;
}
