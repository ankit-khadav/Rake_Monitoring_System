import { connectMysql, getPool, closeMysql } from './db.js';
// @turf/turf v6 is CJS — use default import on Node 22+ strict ESM
import turf from '@turf/turf';
const { booleanPointInPolygon, point } = turf;
import type { Rake, Zone } from './types.js';

// MySQL DATETIME wants 'YYYY-MM-DD HH:MM:SS' (UTC)
function toMysqlDatetime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

// ---------------------------------------------------------------------------
// Zones — GeoJSON coordinates are [lng, lat] per GeoJSON spec
// All polygons are ~400m × 400m boxes around a Nagpur-area mock yard layout
// ---------------------------------------------------------------------------
const ZONES: Zone[] = [
  {
    zoneId: 'LOADING-YARD-1',
    name: 'LOADING-YARD-1',
    polygon: {
      type: 'Polygon',
      coordinates: [[
        [79.0862, 21.1438],
        [79.0902, 21.1438],
        [79.0902, 21.1478],
        [79.0862, 21.1478],
        [79.0862, 21.1438]
      ]]
    },
    expectedDwellMinutes: 3   // 3-min demo threshold so RAKE-06 triggers delay
  },
  {
    zoneId: 'SIDING-A',
    name: 'SIDING-A',
    polygon: {
      type: 'Polygon',
      coordinates: [[
        [79.0930, 21.1500],
        [79.0970, 21.1500],
        [79.0970, 21.1540],
        [79.0930, 21.1540],
        [79.0930, 21.1500]
      ]]
    },
    expectedDwellMinutes: 3
  },
  {
    zoneId: 'DISPATCH-YARD',
    name: 'DISPATCH-YARD',
    polygon: {
      type: 'Polygon',
      coordinates: [[
        [79.1000, 21.1360],
        [79.1040, 21.1360],
        [79.1040, 21.1400],
        [79.1000, 21.1400],
        [79.1000, 21.1360]
      ]]
    },
    expectedDwellMinutes: 3
  }
];

// ---------------------------------------------------------------------------
// Rakes — varied material / source / eta / status / priority
// ---------------------------------------------------------------------------
const RAKES: Rake[] = [
  {
    rakeId: 'RAKE-01',
    material: 'Coal',
    quantity: 3200,
    source: 'Wardha',
    eta: '2026-06-04T06:00:00.000Z',
    status: 'inbound',
    priority: 1
  },
  {
    rakeId: 'RAKE-02',
    material: 'Iron Ore',
    quantity: 2800,
    source: 'Bhilai',
    eta: '2026-06-04T08:30:00.000Z',
    status: 'loading',
    priority: 2
  },
  {
    rakeId: 'RAKE-03',
    material: 'Cement',
    quantity: 1500,
    source: 'Jabalpur',
    eta: '2026-06-04T10:00:00.000Z',
    status: 'unloading',
    priority: 3
  },
  {
    rakeId: 'RAKE-04',
    material: 'Fertilizer',
    quantity: 2100,
    source: 'Mumbai',
    eta: '2026-06-04T04:00:00.000Z',
    status: 'dispatched',
    priority: 2
  },
  {
    rakeId: 'RAKE-05',
    material: 'Coal',
    quantity: 3000,
    source: 'Chandrapur',
    eta: '2026-06-04T12:00:00.000Z',
    status: 'inbound',
    priority: 1
  },
  {
    rakeId: 'RAKE-06',
    material: 'Steel',
    quantity: 2600,
    source: 'Raipur',
    eta: '2026-06-04T09:00:00.000Z',
    status: 'loading',
    priority: 1  // high-priority rake that triggers delay demo
  }
];

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------
async function seed() {
  await connectMysql();
  const pool = getPool();

  // Zones (upsert on duplicate name)
  for (const zone of ZONES) {
    await pool.execute(
      `INSERT INTO zones (name, polygon, expectedDwellMinutes)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         polygon              = VALUES(polygon),
         expectedDwellMinutes = VALUES(expectedDwellMinutes)`,
      [zone.name, JSON.stringify(zone.polygon), zone.expectedDwellMinutes]
    );
  }

  // Rakes (upsert on duplicate rakeId)
  for (const rake of RAKES) {
    await pool.execute(
      `INSERT INTO rakes (rakeId, material, quantity, source, eta, status, priority)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         material = VALUES(material),
         quantity = VALUES(quantity),
         source   = VALUES(source),
         eta      = VALUES(eta),
         status   = VALUES(status),
         priority = VALUES(priority)`,
      [
        rake.rakeId,
        rake.material,
        rake.quantity,
        rake.source,
        toMysqlDatetime(rake.eta),
        rake.status,
        rake.priority
      ]
    );
  }

  // ---------------------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------------------
  const [zoneRows] = await pool.execute('SELECT COUNT(*) AS count FROM zones') as [Array<{ count: number }>, unknown];
  const [rakeRows] = await pool.execute('SELECT COUNT(*) AS count FROM rakes') as [Array<{ count: number }>, unknown];

  console.log('\nSeed complete:');
  console.log(`  Zones:  ${zoneRows[0].count}`);
  console.log(`  Rakes:  ${rakeRows[0].count}`);

  console.log('\nZone list:');
  const [zones] = await pool.execute('SELECT name, expectedDwellMinutes FROM zones') as [Array<{ name: string; expectedDwellMinutes: number }>, unknown];
  for (const z of zones) {
    console.log(`  ${z.name.padEnd(20)} expectedDwell=${z.expectedDwellMinutes}min`);
  }

  console.log('\nRake list:');
  const [rakes] = await pool.execute('SELECT rakeId, material, source, status, priority FROM rakes ORDER BY priority') as [Array<{ rakeId: string; material: string; source: string; status: string; priority: number }>, unknown];
  for (const r of rakes) {
    console.log(`  ${r.rakeId}  material=${r.material.padEnd(12)} source=${r.source.padEnd(12)} status=${r.status.padEnd(12)} priority=${r.priority}`);
  }

  // ---------------------------------------------------------------------------
  // Geofence verify (replaces MongoDB $geoWithin — uses Turf.js point-in-polygon)
  // ---------------------------------------------------------------------------
  const loadingYard = ZONES.find(z => z.name === 'LOADING-YARD-1')!;

  const ptInside = point([79.0882, 21.1458]);  // centre of LOADING-YARD-1
  const ptOutside = point([79.2000, 21.2000]); // far outside all zones

  // Cast through unknown: our Zod type uses [number,number][][] while Turf wants number[][][]
  type TurfPolygon = { type: 'Polygon'; coordinates: number[][][] };
  const poly = loadingYard.polygon as unknown as TurfPolygon;
  const insideResult  = booleanPointInPolygon(ptInside,  poly);
  const outsideResult = booleanPointInPolygon(ptOutside, poly);

  console.log('\nGeofence verify (Turf.js booleanPointInPolygon — MySQL equivalent of $geoWithin):');
  console.log(`  [79.0882, 21.1458] inside LOADING-YARD-1: ${insideResult}  (expected: true)`);
  console.log(`  [79.2000, 21.2000] inside LOADING-YARD-1: ${outsideResult}  (expected: false)`);

  if (!insideResult || outsideResult) {
    console.error('\nGeofence verify FAILED');
    process.exit(1);
  }
  console.log('\nAll checks passed.');

  await closeMysql();
}

seed().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});
