// @turf/turf v6 is CJS — use default import on Node 22+ strict ESM
import turf from '@turf/turf';
const { booleanPointInPolygon, point } = turf;
import { getPool } from '../db.js';
import type { GeoJsonPolygon } from '../types.js';

type TurfPolygon = { type: 'Polygon'; coordinates: number[][][] };

export interface ZoneRecord {
  dbId: number;
  name: string;
  polygon: GeoJsonPolygon;
  expectedDwellMinutes: number;
}

let cache: ZoneRecord[] | null = null;

async function loadZones(): Promise<ZoneRecord[]> {
  if (cache) return cache;
  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT id, name, polygon, expectedDwellMinutes FROM zones'
  ) as [Array<{ id: number; name: string; polygon: string | GeoJsonPolygon; expectedDwellMinutes: number }>, unknown];
  // mysql2 v3 auto-parses JSON columns into objects; guard against both string and object
  cache = rows.map(r => ({
    dbId: r.id,
    name: r.name,
    polygon: (typeof r.polygon === 'string' ? JSON.parse(r.polygon) : r.polygon) as GeoJsonPolygon,
    expectedDwellMinutes: r.expectedDwellMinutes
  }));
  return cache;
}

// Call when zones master data changes
export function invalidateZoneCache(): void {
  cache = null;
}

// MySQL equivalent of $geoWithin — Turf.js point-in-polygon over all zones
export async function zoneForPoint(lat: number, lng: number): Promise<ZoneRecord | null> {
  const zones = await loadZones();
  const pt = point([lng, lat]); // GeoJSON order: [lng, lat]
  for (const zone of zones) {
    if (booleanPointInPolygon(pt, zone.polygon as unknown as TurfPolygon)) {
      return zone;
    }
  }
  return null;
}
