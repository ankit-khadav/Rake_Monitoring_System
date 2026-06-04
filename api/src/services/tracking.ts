import type { ResultSetHeader } from 'mysql2';
import cron from 'node-cron';
import { getPool } from '../db.js';
import { config } from '../config.js';
import { PingSchema } from '../types.js';
import { zoneForPoint } from './geofence.js';
import { getIo } from '../socket.js';

export interface EnrichedEvent {
  rakeId: string;
  lat: number;
  lng: number;
  speed: number;
  heading?: number;
  zoneId: string | null;
  status: string;
  dwellSeconds: number;
  idleSeconds: number;
  delayed: boolean;
  stale: false;
}

interface RakeState {
  zoneId: string | null;
  zoneDbId: number | null;
  zoneExpectedDwellMinutes: number;
  openTatEventId: number | null;
  openTatEntryAt: Date | null;
  accumulatedIdleSecs: number;
  lastPingAt: Date;
  status: string;
  wasDelayed: boolean;  // tracks first-delay transition for activity event
}

// In-memory state — survives hot-reload, resets on full restart (acceptable for PoC)
const rakeState = new Map<string, RakeState>();

function getState(rakeId: string): RakeState {
  if (!rakeState.has(rakeId)) {
    rakeState.set(rakeId, {
      zoneId: null,
      zoneDbId: null,
      zoneExpectedDwellMinutes: 0,
      openTatEventId: null,
      openTatEntryAt: null,
      accumulatedIdleSecs: 0,
      lastPingAt: new Date(0), // epoch = never pinged sentinel
      status: 'inbound',
      wasDelayed: false,
    });
  }
  return rakeState.get(rakeId)!;
}

function toMysqlDatetime(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ');
}

// ---------------------------------------------------------------------------
// ingest — main pipeline
// ---------------------------------------------------------------------------
export async function ingest(raw: unknown): Promise<EnrichedEvent> {
  const ping = PingSchema.parse(raw);
  const pool = getPool();
  const pingTime = new Date(ping.timestamp);
  const state = getState(ping.rakeId);

  // 1. Persist position
  await pool.execute(
    `INSERT INTO positions (rakeId, lat, lng, speed, heading, timestamp)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      ping.rakeId,
      ping.lat,
      ping.lng,
      ping.speed,
      ping.heading ?? null,
      toMysqlDatetime(ping.timestamp)
    ]
  );

  // 2. Refresh rake status from DB on first ping (then cache it)
  if (state.lastPingAt.getTime() === 0) {
    const [rows] = await pool.execute(
      'SELECT status FROM rakes WHERE rakeId = ?',
      [ping.rakeId]
    ) as [Array<{ status: string }>, unknown];
    if (rows.length > 0) state.status = rows[0].status;
  }

  // 3. Resolve zone (Turf.js — replaces MongoDB $geoWithin)
  const zone = await zoneForPoint(ping.lat, ping.lng);
  const currentZoneId = zone?.name ?? null;
  const currentZoneDbId = zone?.dbId ?? null;

  const prevZoneId = state.zoneId;
  const deltaSecs = state.lastPingAt.getTime() > 0
    ? (pingTime.getTime() - state.lastPingAt.getTime()) / 1000
    : 0;

  // 4. Zone transition / TAT logic
  const io = getIo();
  const emitActivity = (type: string, detail: string) =>
    io.emit('activity', { ts: new Date().toISOString(), type, rakeId: ping.rakeId, zoneId: currentZoneId, detail });

  if (currentZoneId !== prevZoneId) {
    // --- Close previous open TAT event ---
    if (prevZoneId !== null && state.openTatEventId !== null && state.openTatEntryAt !== null) {
      const dwell = Math.round((pingTime.getTime() - state.openTatEntryAt.getTime()) / 1000);
      const wasDelayedOnExit = dwell > state.zoneExpectedDwellMinutes * 60;
      await pool.execute(
        `UPDATE tat_events
         SET exitAt = ?, dwellSeconds = ?, idleSeconds = ?, is_delayed = ?
         WHERE id = ?`,
        [
          toMysqlDatetime(pingTime.toISOString()),
          dwell,
          Math.round(state.accumulatedIdleSecs),
          wasDelayedOnExit,
          state.openTatEventId
        ]
      );
      io.emit('activity', {
        ts: new Date().toISOString(), type: 'zone_exit',
        rakeId: ping.rakeId, zoneId: prevZoneId,
        detail: `${ping.rakeId} exited ${prevZoneId} (dwell ${Math.floor(dwell/60)}m ${dwell%60}s)`,
      });
      state.wasDelayed = false;
    }

    // --- Open new TAT event for entered zone ---
    let newTatId: number | null = null;
    if (currentZoneId !== null && currentZoneDbId !== null) {
      const [result] = await pool.execute(
        `INSERT INTO tat_events (rakeId, zoneId, entryAt, idleSeconds, is_delayed)
         VALUES (?, ?, ?, 0, FALSE)`,
        [ping.rakeId, currentZoneDbId, toMysqlDatetime(ping.timestamp)]
      ) as [ResultSetHeader, unknown];
      newTatId = result.insertId;
      io.emit('activity', {
        ts: new Date().toISOString(), type: 'zone_entry',
        rakeId: ping.rakeId, zoneId: currentZoneId,
        detail: `${ping.rakeId} entered ${currentZoneId}`,
      });
    }

    // Update in-memory state for new zone
    state.zoneId = currentZoneId;
    state.zoneDbId = currentZoneDbId;
    state.zoneExpectedDwellMinutes = zone?.expectedDwellMinutes ?? 0;
    state.openTatEventId = newTatId;
    state.openTatEntryAt = currentZoneId !== null ? pingTime : null;
    state.accumulatedIdleSecs = 0;

  } else if (currentZoneId !== null && state.openTatEventId !== null && state.openTatEntryAt !== null) {
    // --- Same zone — accumulate idle and check delay ---
    if (ping.speed <= config.SPEED_IDLE_KMH) {
      state.accumulatedIdleSecs += deltaSecs;
    }
    const dwellSecs = Math.round((pingTime.getTime() - state.openTatEntryAt.getTime()) / 1000);
    const isDelayed = dwellSecs > state.zoneExpectedDwellMinutes * 60;

    await pool.execute(
      `UPDATE tat_events SET idleSeconds = ?, is_delayed = ? WHERE id = ?`,
      [Math.round(state.accumulatedIdleSecs), isDelayed, state.openTatEventId]
    );

    // Emit delay activity once per delay transition
    if (isDelayed && !state.wasDelayed) {
      state.wasDelayed = true;
      emitActivity('delay',
        `⚠ ${ping.rakeId} DELAYED in ${currentZoneId} (${Math.floor(dwellSecs/60)}m ${dwellSecs%60}s > ${state.zoneExpectedDwellMinutes}m limit)`
      );
    }
  }

  state.lastPingAt = pingTime;

  // 5. Build enriched event
  const dwellSeconds = (currentZoneId !== null && state.openTatEntryAt !== null)
    ? Math.round((pingTime.getTime() - state.openTatEntryAt.getTime()) / 1000)
    : 0;

  return {
    rakeId: ping.rakeId,
    lat: ping.lat,
    lng: ping.lng,
    speed: ping.speed,
    heading: ping.heading,
    zoneId: currentZoneId,
    status: state.status,
    dwellSeconds,
    idleSeconds: Math.round(state.accumulatedIdleSecs),
    delayed: dwellSeconds > state.zoneExpectedDwellMinutes * 60,
    stale: false
  };
}

// ---------------------------------------------------------------------------
// Stale job — runs every 30s, emits 'stale' for silent rakes
// ---------------------------------------------------------------------------
export function startStaleJob(): void {
  cron.schedule('*/30 * * * * *', () => {
    const io = getIo();
    const now = Date.now();
    for (const [rakeId, state] of rakeState.entries()) {
      if (state.lastPingAt.getTime() === 0) continue; // never pinged
      const elapsed = (now - state.lastPingAt.getTime()) / 1000;
      if (elapsed > config.STALE_SECONDS) {
        io.emit('stale', { rakeId, stale: true, secsSinceLastPing: Math.round(elapsed) });
      }
    }
  });
}
