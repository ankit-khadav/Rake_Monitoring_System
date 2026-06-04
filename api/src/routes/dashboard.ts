import { Router } from 'express';
import { getPool } from '../db.js';
import { config } from '../config.js';

export const dashboardRouter = Router();

function toMysqlDatetime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

// ---------------------------------------------------------------------------
// GET /api/rakes
// All rakes with latest position (window fn), current open TAT event, stale flag
// ---------------------------------------------------------------------------
dashboardRouter.get('/rakes', async (_req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.execute(
      `SELECT
         r.rakeId,
         r.material,
         r.quantity,
         r.source,
         r.eta,
         r.status,
         r.priority,
         lp.lat,
         lp.lng,
         lp.speed,
         lp.heading,
         lp.timestamp              AS lastSeenAt,
         z.name                    AS zoneId,
         te.entryAt                AS zoneEntryAt,
         COALESCE(te.idleSeconds, 0)   AS idleSeconds,
         COALESCE(te.is_delayed, 0)    AS is_delayed,
         CASE WHEN te.id IS NOT NULL
              THEN TIMESTAMPDIFF(SECOND, te.entryAt, NOW())
              ELSE 0
         END                       AS dwellSeconds,
         CASE
           WHEN lp.timestamp IS NULL                                        THEN 1
           WHEN TIMESTAMPDIFF(SECOND, lp.timestamp, NOW()) > ?             THEN 1
           ELSE 0
         END                       AS stale
       FROM rakes r
       /* Latest position per rake — MySQL 8 window function */
       LEFT JOIN (
         SELECT rakeId, lat, lng, speed, heading, timestamp
         FROM (
           SELECT *,
             ROW_NUMBER() OVER (PARTITION BY rakeId ORDER BY timestamp DESC) AS rn
           FROM positions
         ) ranked
         WHERE rn = 1
       ) lp ON lp.rakeId = r.rakeId
       /* Latest open TAT event per rake */
       LEFT JOIN (
         SELECT *
         FROM (
           SELECT *,
             ROW_NUMBER() OVER (PARTITION BY rakeId ORDER BY entryAt DESC) AS rn
           FROM tat_events
           WHERE exitAt IS NULL
         ) ranked_te
         WHERE rn = 1
       ) te ON te.rakeId = r.rakeId
       LEFT JOIN zones z ON z.id = te.zoneId
       ORDER BY r.priority ASC, r.rakeId ASC`,
      [config.STALE_SECONDS]
    ) as [Array<Record<string, unknown>>, unknown];

    res.json(rows);
  } catch (err) {
    console.error('GET /rakes:', err);
    res.status(500).json({ error: 'internal error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/zones  →  GeoJSON FeatureCollection (for Leaflet geofence overlay)
// ---------------------------------------------------------------------------
dashboardRouter.get('/zones', async (_req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, name, polygon, expectedDwellMinutes FROM zones'
    ) as [Array<{ id: number; name: string; polygon: string; expectedDwellMinutes: number }>, unknown];

    res.json({
      type: 'FeatureCollection',
      features: rows.map(z => ({
        type: 'Feature',
        properties: { zoneId: z.name, expectedDwellMinutes: z.expectedDwellMinutes },
        geometry: typeof z.polygon === 'string' ? JSON.parse(z.polygon) : z.polygon
      }))
    });
  } catch (err) {
    console.error('GET /zones:', err);
    res.status(500).json({ error: 'internal error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/kpis
// Single round-trip via scalar subqueries (MySQL equivalent of aggregation pipeline)
// ---------------------------------------------------------------------------
dashboardRouter.get('/kpis', async (_req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.execute(`
      SELECT
        (SELECT COUNT(DISTINCT rakeId)
           FROM tat_events WHERE exitAt IS NULL
        ) AS activeRakes,

        (SELECT COALESCE(ROUND(AVG(dwellSeconds)), 0)
           FROM tat_events
           WHERE exitAt IS NOT NULL
             AND dwellSeconds IS NOT NULL
             AND DATE(entryAt) = CURDATE()
        ) AS avgTatSeconds,

        (SELECT COALESCE(ROUND(AVG(dwellSeconds)), 0)
           FROM tat_events
           WHERE exitAt IS NOT NULL AND dwellSeconds IS NOT NULL
        ) AS baselineTatSeconds,

        (SELECT COALESCE(SUM(idleSeconds), 0)
           FROM tat_events WHERE DATE(entryAt) = CURDATE()
        ) AS totalIdleSeconds,

        (SELECT COUNT(*)
           FROM tat_events WHERE exitAt IS NULL AND is_delayed = TRUE
        ) AS delayedCount
    `) as [Array<{
      activeRakes: number;
      avgTatSeconds: number;
      baselineTatSeconds: number;
      totalIdleSeconds: number;
      delayedCount: number;
    }>, unknown];

    res.json(rows[0]);
  } catch (err) {
    console.error('GET /kpis:', err);
    res.status(500).json({ error: 'internal error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/analytics/tat-distribution  →  histogram buckets
// ---------------------------------------------------------------------------
dashboardRouter.get('/analytics/tat-distribution', async (_req, res) => {
  try {
    const pool = getPool();
    // Wrap in derived table so GROUP BY can reference the alias unambiguously
    const [rows] = await pool.execute(`
      SELECT bucket, COUNT(*) AS count
      FROM (
        SELECT
          CASE
            WHEN dwellSeconds < 1800 THEN '0-30min'
            WHEN dwellSeconds < 3600 THEN '30-60min'
            WHEN dwellSeconds < 5400 THEN '60-90min'
            WHEN dwellSeconds < 7200 THEN '90-120min'
            ELSE                          '120+min'
          END AS bucket,
          CASE
            WHEN dwellSeconds < 1800 THEN 0
            WHEN dwellSeconds < 3600 THEN 1
            WHEN dwellSeconds < 5400 THEN 2
            WHEN dwellSeconds < 7200 THEN 3
            ELSE                          4
          END AS sort_key
        FROM tat_events
        WHERE exitAt IS NOT NULL AND dwellSeconds IS NOT NULL
      ) b
      GROUP BY bucket, sort_key
      ORDER BY sort_key
    `) as [Array<{ bucket: string; count: number }>, unknown];

    // Guarantee all 5 buckets are present even when empty
    const ORDER = ['0-30min', '30-60min', '60-90min', '90-120min', '120+min'];
    const found = new Map(rows.map(r => [r.bucket, Number(r.count)]));
    res.json(ORDER.map(b => ({ bucket: b, count: found.get(b) ?? 0 })));
  } catch (err) {
    console.error('GET /analytics/tat-distribution:', err);
    res.status(500).json({ error: 'internal error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/analytics/idle-by-zone
// ---------------------------------------------------------------------------
dashboardRouter.get('/analytics/idle-by-zone', async (_req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.execute(`
      SELECT z.name AS zoneId, COALESCE(SUM(te.idleSeconds), 0) AS idleSeconds
      FROM zones z
      LEFT JOIN tat_events te ON te.zoneId = z.id
      GROUP BY z.id, z.name
      ORDER BY idleSeconds DESC
    `) as [Array<{ zoneId: string; idleSeconds: number }>, unknown];

    res.json(rows);
  } catch (err) {
    console.error('GET /analytics/idle-by-zone:', err);
    res.status(500).json({ error: 'internal error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/positions?rakeId=&start=&end=   →  historical playback
// ---------------------------------------------------------------------------
dashboardRouter.get('/positions', async (req, res) => {
  try {
    const { rakeId, start, end } = req.query;

    if (!rakeId || typeof rakeId !== 'string') {
      res.status(400).json({ error: 'rakeId query param is required' });
      return;
    }

    let startDate: Date;
    let endDate: Date;
    try {
      startDate = typeof start === 'string'
        ? new Date(start)
        : new Date(Date.now() - 24 * 3600 * 1000);
      endDate   = typeof end === 'string' ? new Date(end) : new Date();
      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) throw new Error('bad date');
    } catch {
      res.status(400).json({ error: 'invalid start/end — use ISO 8601 format' });
      return;
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      `SELECT rakeId, lat, lng, speed, heading, timestamp
       FROM   positions
       WHERE  rakeId    = ?
         AND  timestamp >= ?
         AND  timestamp <= ?
       ORDER  BY timestamp ASC
       LIMIT  10000`,
      [rakeId, toMysqlDatetime(startDate.toISOString()), toMysqlDatetime(endDate.toISOString())]
    ) as [Array<Record<string, unknown>>, unknown];

    res.json(rows);
  } catch (err) {
    console.error('GET /positions:', err);
    res.status(500).json({ error: 'internal error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/alerts  →  delay + excess-idle + stale, merged and sorted
// ---------------------------------------------------------------------------
dashboardRouter.get('/alerts', async (_req, res) => {
  try {
    const pool = getPool();

    // 1. Delay alerts — TAT events flagged as delayed in the last 7 days
    const [delayAlerts] = await pool.execute(`
      SELECT
        'delay'                                                            AS type,
        te.rakeId,
        z.name                                                             AS zoneId,
        te.entryAt                                                         AS timestamp,
        COALESCE(te.dwellSeconds, TIMESTAMPDIFF(SECOND, te.entryAt, NOW())) AS valueSeconds,
        IF(te.exitAt IS NULL, 'open', 'closed')                            AS eventStatus
      FROM  tat_events te
      JOIN  zones z ON z.id = te.zoneId
      WHERE te.is_delayed = TRUE
        AND te.entryAt >= NOW() - INTERVAL 7 DAY
      ORDER BY te.entryAt DESC
      LIMIT 20
    `) as [Array<Record<string, unknown>>, unknown];

    // 2. Excess-idle alerts — idleSeconds above configured threshold
    const [idleAlerts] = await pool.execute(`
      SELECT
        'idle'                                  AS type,
        te.rakeId,
        z.name                                  AS zoneId,
        te.entryAt                              AS timestamp,
        te.idleSeconds                          AS valueSeconds,
        IF(te.exitAt IS NULL, 'open', 'closed') AS eventStatus
      FROM  tat_events te
      JOIN  zones z ON z.id = te.zoneId
      WHERE te.idleSeconds > ?
        AND te.entryAt >= NOW() - INTERVAL 7 DAY
      ORDER BY te.idleSeconds DESC
      LIMIT 20
    `, [config.IDLE_SECONDS]) as [Array<Record<string, unknown>>, unknown];

    // 3. Stale alerts — rakes silent for longer than STALE_SECONDS
    const [staleAlerts] = await pool.execute(`
      SELECT
        'stale'                                               AS type,
        r.rakeId,
        NULL                                                  AS zoneId,
        lp.last_ts                                            AS timestamp,
        TIMESTAMPDIFF(SECOND, lp.last_ts, NOW())              AS valueSeconds,
        'active'                                              AS eventStatus
      FROM  rakes r
      JOIN  (
        SELECT rakeId, MAX(timestamp) AS last_ts
        FROM   positions
        GROUP  BY rakeId
      ) lp ON lp.rakeId = r.rakeId
      WHERE TIMESTAMPDIFF(SECOND, lp.last_ts, NOW()) > ?
    `, [config.STALE_SECONDS]) as [Array<Record<string, unknown>>, unknown];

    const tsMs = (row: Record<string, unknown>): number => {
      const v = row['timestamp'];
      return v instanceof Date ? v.getTime() : new Date(String(v)).getTime();
    };

    const alerts = [...delayAlerts, ...idleAlerts, ...staleAlerts]
      .sort((a, b) => tsMs(b) - tsMs(a))
      .slice(0, 50);

    res.json(alerts);
  } catch (err) {
    console.error('GET /alerts:', err);
    res.status(500).json({ error: 'internal error' });
  }
});
