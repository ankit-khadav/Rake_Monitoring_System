import { useMemo, useRef, useState, useEffect } from 'react';
import MapView from '../MapView';
import type { KPIs, Rake, ZoneFeatureCollection, TatBucket, IdleByZone, AlertItem, ActivityEvent } from '../../types';
import type { Theme } from '../TopBar';
import { formatDistanceToNow } from 'date-fns';
import { fmtScaled, SCALE, scaledLimitMins } from '../../utils/scale';

// ── Geo helpers ──────────────────────────────────────────────────
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371, toR = (d: number) => d * Math.PI / 180;
  const a = Math.sin(toR(lat2 - lat1) / 2) ** 2 +
    Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(toR(lng2 - lng1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function zoneCentroid(coords: number[][]): { lat: number; lng: number } {
  const n = coords.length - 1; // exclude closing duplicate point
  return {
    lat: coords.slice(0, n).reduce((s, c) => s + c[1], 0) / n,
    lng: coords.slice(0, n).reduce((s, c) => s + c[0], 0) / n,
  };
}

// ── Format helpers ───────────────────────────────────────────────
function fmt(n: number | null | undefined): string {
  const s = Number(n ?? 0);
  if (!s || isNaN(s) || s <= 0) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}
function fmtDist(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
}

const STATUS_COLOR: Record<string, string> = {
  inbound:    'var(--blue)',
  loading:    'var(--accent)',
  unloading:  'var(--violet)',
  dispatched: 'var(--green)',
};

// ── Props ─────────────────────────────────────────────────────────
interface Props {
  kpis:         KPIs | null;
  rakes:        Rake[];
  zones:        ZoneFeatureCollection | null;
  tatDist:      TatBucket[];
  idleByZone:   IdleByZone[];
  alerts:       AlertItem[];
  theme:        Theme;
  activityLog:  ActivityEvent[];
}

export default function LivePage({ kpis, rakes, zones, alerts, theme, activityLog }: Props) {
  // ── KPI derived ──────────────────────────────────────────────────
  const avg      = Number(kpis?.avgTatSeconds ?? 0);
  const baseline = Number(kpis?.baselineTatSeconds ?? 0);
  // Show the 24h average; if it is momentarily empty fall back to the all-time
  // baseline so the tile always displays a real turnaround figure (never "—").
  const tatDisplaySecs = avg > 0 ? avg : baseline;
  const diff     = avg - baseline;
  const pct      = baseline > 0 ? Math.abs(Math.round(diff / baseline * 100)) : 0;
  const tatBetter = diff <= 0;

  const activeCount  = rakes.filter(r => !r.stale).length;
  const totalIdleMin = Math.round(rakes.reduce((s, r) => s + Number(r.idleSeconds ?? 0), 0) / 60);
  const recentAlerts = alerts.slice(0, 3);

  // Recently departed: last 5 zone_exit activity events
  const recentDepartures = useMemo(() =>
    activityLog.filter(e => e.type === 'zone_exit').slice(0, 5),
  [activityLog]);

  // ── Zone centroids (memoised from GeoJSON polygons) ──────────────
  const zoneMeta = useMemo(() => {
    const m: Record<string, { lat: number; lng: number; expectedDwellMinutes: number }> = {};
    zones?.features.forEach(f => {
      const c = zoneCentroid(f.geometry.coordinates[0]);
      m[f.properties.zoneId] = { ...c, expectedDwellMinutes: f.properties.expectedDwellMinutes };
    });
    return m;
  }, [zones]);

  // ── Zone occupancy — count every rake that has a confirmed zoneId ──
  const stableZoneCount = useMemo(() => {
    const m: Record<string, number> = {};
    rakes.forEach(r => { if (r.zoneId) m[r.zoneId] = (m[r.zoneId] ?? 0) + 1; });
    return m;
  }, [rakes]);

  // ── Debounced rakes for Yard Queue — updates every 20 s so the panel is readable ──
  // Live rakes still drive the map and status cards; only the queue uses this slower state.
  const [queueRakes, setQueueRakes] = useState<Rake[]>([]);
  // Keep a ref to the latest rakes so the interval always reads fresh data
  const rakesRef = useRef<Rake[]>(rakes);
  rakesRef.current = rakes;

  // Populate immediately when rakes first arrive, then refresh every 20 s via interval.
  // setInterval fires on its own schedule — it is NOT reset by ping updates,
  // which was the bug with the previous debounce approach.
  useEffect(() => {
    // Immediate first load
    if (rakes.length > 0) setQueueRakes(rakes);
  }, [rakes.length > 0]); // fires once when rakes first populates

  useEffect(() => {
    const id = setInterval(() => {
      setQueueRakes([...rakesRef.current]);
    }, 20_000); // slow, steady refresh — queue stays readable
    return () => clearInterval(id);
  }, []); // mount once

  // ── Distance from each transit rake to every zone centre ──────────
  const rakeDistances = useMemo(() => {
    const result: Record<string, { nearest: string; distKm: number; allDists: Record<string, number> }> = {};
    queueRakes.forEach(r => {
      if (r.lat == null || r.lng == null) return;
      const lat = Number(r.lat), lng = Number(r.lng);
      const allDists: Record<string, number> = {};
      let nearest = '', minDist = Infinity;
      Object.entries(zoneMeta).forEach(([zoneId, center]) => {
        const d = haversineKm(lat, lng, center.lat, center.lng);
        allDists[zoneId] = d;
        if (d < minDist) { minDist = d; nearest = zoneId; }
      });
      result[r.rakeId] = { nearest, distKm: minDist, allDists };
    });
    return result;
  }, [queueRakes, zoneMeta]);

  // ── Yard Queue Intelligence ───────────────────────────────────────
  // Uses queueRakes (debounced 20 s) so the panel is stable and readable.
  const yardQueue = useMemo(() => {
    return Object.entries(zoneMeta).map(([zoneId, meta]) => {
      const limitSecs = meta.expectedDwellMinutes * 60;

      const occupants = queueRakes
        .filter(r => r.zoneId === zoneId && !r.stale)
        .map(r => {
          const dwell     = Number(r.dwellSeconds);
          const remaining = Math.max(0, limitSecs - dwell);
          return {
            rakeId: r.rakeId, material: r.material,
            dwellSecs: dwell, remainingSecs: remaining,
            isOverdue: dwell > limitSecs,
            overdueBy: dwell > limitSecs ? dwell - limitSecs : 0,
          };
        })
        .sort((a, b) => b.dwellSecs - a.dwellSecs);

      const approaching = queueRakes
        .filter(r => !r.zoneId && !r.stale && r.lat != null && r.lng != null)
        .map(r => {
          const dist    = rakeDistances[r.rakeId]?.allDists[zoneId] ?? Infinity;
          const speed   = Number(r.speed ?? 0);
          const etaMins = speed > 1 ? Math.round((dist / speed) * 60) : null;
          return { rakeId: r.rakeId, material: r.material, distKm: dist, etaMins, speed };
        })
        .filter(r => r.distKm < 5)
        .sort((a, b) => a.distKm - b.distKm);

      const minRemaining = occupants.length === 0 ? 0
        : Math.min(...occupants.map(o => o.remainingSecs));
      const hasOverdue   = occupants.some(o => o.isOverdue);

      return { zoneId, meta, occupants, approaching, minRemaining, hasOverdue };
    });
  }, [queueRakes, zoneMeta, rakeDistances]);

  // Priority-sorted rake list: delayed → in-zone → transit → stale
  const sortedRakes = useMemo(() =>
    [...rakes].sort((a, b) => {
      const s = (r: Rake) => r.is_delayed ? 0 : r.stale ? 3 : r.zoneId ? 1 : 2;
      return s(a) - s(b);
    }),
  [rakes]);

  // ── Render ────────────────────────────────────────────────────────
  return (
    <div style={{
      height: '100%', overflowY: 'auto', padding: '20px 24px',
      fontFamily: "'IBM Plex Sans', sans-serif",
      display: 'flex', flexDirection: 'column', gap: '18px',
    }}>

      {/* Page header */}
      <div>
        <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>
          Live Dashboard
        </h1>
        <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-2)' }}>
          Real-time GPS tracking · zone geofencing · TAT &amp; idle analytics
        </p>
      </div>

      {/* ── TOP GRID: square map (left 50%) + KPIs + zone occupancy (right 50%) ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: 'auto 1fr', gap: '14px' }}>

        {/* MAP — fills left column, both rows */}
        <div style={{
          gridColumn: 1, gridRow: '1 / 3',
          width: '100%', height: '420px',
          borderRadius: '8px', overflow: 'hidden',
          border: '1px solid var(--border)', position: 'relative',
        }}>
          <div style={{
            position: 'absolute', top: 8, left: 8, zIndex: 500,
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: '4px', padding: '3px 8px',
            fontSize: '10px', fontWeight: 600, color: 'var(--text-2)',
          }}>
            Live GPS · {activeCount} active
          </div>
          <MapView zones={zones} rakes={rakes} theme={theme} />
        </div>

        {/* KPI tiles — top-right */}
        <div style={{ gridColumn: 2, gridRow: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          <KpiTile label="Active rakes"  value={String(activeCount)}  sub={`${rakes.length} total`}    color="var(--blue)" />
          <KpiTile label="Avg TAT (24h)" value={fmtScaled(tatDisplaySecs)}
            sub={avg > 0 && baseline > 0 ? `${tatBetter ? '↓' : '↑'}${pct}% vs ${fmtScaled(baseline)} baseline` : 'rolling 24-hour average'}
            color={tatBetter ? 'var(--green)' : diff > 120 ? 'var(--red)' : 'var(--accent)'} />
          {/* Distinct rakes that were delayed at least once in the last 24 hours */}
          <KpiTile label="Delayed (24h)"
            value={String(Number(kpis?.delayedCount ?? 0))}
            sub="rakes delayed in last 24 hours"
            color={Number(kpis?.delayedCount ?? 0) > 0 ? 'var(--red)' : 'var(--green)'} />
        </div>

        {/* Zone Occupancy — bottom-right, compact */}
        <div className="card" style={{ gridColumn: 2, gridRow: 2, padding: '10px 12px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-2)', letterSpacing: '0.05em', marginBottom: '8px', textTransform: 'uppercase' }}>
            Zone Occupancy
          </div>
          {(zones?.features ?? []).map(f => {
            const name    = f.properties.zoneId;
            const count   = stableZoneCount[name] ?? 0;
            const expected = f.properties.expectedDwellMinutes;
            const pctFull  = Math.min(100, count * 20);
            return (
              <div key={name} style={{ marginBottom: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text)', fontWeight: 500 }}>{name}</span>
                  <span style={{ fontSize: '10px', fontFamily: 'IBM Plex Mono, monospace', color: count > 0 ? 'var(--accent)' : 'var(--text-2)' }}>
                    {count} rake{count !== 1 ? 's' : ''} · {Math.round(scaledLimitMins(expected) / 5) * 5}m limit
                  </span>
                </div>
                <div style={{ height: '4px', background: 'var(--border)', borderRadius: '2px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${pctFull}%`, background: count > 0 ? 'var(--accent)' : 'var(--border)', borderRadius: '2px', transition: 'width 1.2s ease' }} />
                </div>
              </div>
            );
          })}
          {(zones?.features.length ?? 0) > 0 && (
            <p style={{ margin: '6px 0 0', fontSize: '10px', color: 'var(--text-2)' }}>
              {Object.keys(stableZoneCount).length} of {zones?.features.length ?? 0} zones occupied
            </p>
          )}
        </div>
      </div>

      {/* ── YARD QUEUE INTELLIGENCE ──────────────────────────────────
          For each zone: who's inside + remaining dwell + approaching rakes + ETA
          Helps dispatchers minimise wait time and sequence rakes optimally.
      ── */}
      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '10px' }}>
          <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>
            Yard Queue Intelligence
          </h2>
          <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>
            Optimise rake scheduling to reduce wait time at each yard
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          {yardQueue.map(({ zoneId, meta, occupants, approaching, minRemaining, hasOverdue }) => {
            // Traffic-light status
            const status = occupants.length === 0 ? 'clear'
              : hasOverdue ? 'overdue'
              : occupants.length > 0 && minRemaining < 60 ? 'clearing'
              : 'busy';
            const statusColor = { clear: 'var(--green)', clearing: 'var(--accent)', busy: 'var(--blue)', overdue: 'var(--red)' }[status];
            const statusLabel = { clear: 'Available', clearing: 'Clearing soon', busy: 'Occupied', overdue: 'Overdue' }[status];

            return (
              <div key={zoneId} className="card" style={{ padding: '12px 14px' }}>
                {/* Zone header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>{zoneId}</div>
                    <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '1px' }}>
                      {Math.round(scaledLimitMins(meta.expectedDwellMinutes) / 5) * 5}m dwell limit
                    </div>
                  </div>
                  <span style={{
                    fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px',
                    color: statusColor, background: `${statusColor}18`, border: `1px solid ${statusColor}33`,
                  }}>
                    {statusLabel}
                  </span>
                </div>

                <div style={{ height: '1px', background: 'var(--border)', margin: '0 0 8px' }} />

                {/* Current occupants */}
                {occupants.length === 0 ? (
                  <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ color: 'var(--green)' }}>✓</span> Yard is empty
                  </div>
                ) : (
                  <div style={{ marginBottom: '8px' }}>
                    <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-2)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Inside now
                    </div>
                    {occupants.map(o => (
                      <div key={o.rakeId} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '4px 0', borderBottom: '1px solid var(--border)',
                      }}>
                        <div>
                          <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', fontWeight: 600, color: 'var(--text)' }}>
                            {o.rakeId}
                          </span>
                          <span style={{ fontSize: '10px', color: 'var(--text-2)', marginLeft: '5px' }}>{o.material}</span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: o.isOverdue ? 'var(--red)' : 'var(--accent)' }}>
                            {fmtScaled(o.dwellSecs)} dwell
                          </div>
                          <div style={{ fontSize: '10px', color: o.isOverdue ? 'var(--red)' : 'var(--text-2)' }}>
                            {o.isOverdue
                              ? `⚠ ${fmtScaled(o.overdueBy)} overdue`
                              : `${fmtScaled(o.remainingSecs)} left`}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Approaching rakes */}
                {approaching.length > 0 && (
                  <div>
                    <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-2)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Approaching
                    </div>
                    {approaching.slice(0, 3).map(a => (
                      <div key={a.rakeId} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '4px 0', borderBottom: '1px solid var(--border)',
                      }}>
                        <div>
                          <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', fontWeight: 600, color: 'var(--text-2)' }}>
                            {a.rakeId}
                          </span>
                          <span style={{ fontSize: '10px', color: 'var(--text-2)', marginLeft: '5px' }}>{a.material}</span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: 'var(--blue)' }}>
                            {fmtDist(a.distKm)} away
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--text-2)' }}>
                            {a.etaMins != null ? `~${a.etaMins}m ETA` : 'speed unknown'}
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Wait-time recommendation */}
                    {occupants.length > 0 && approaching.length > 0 && (
                      <div style={{
                        marginTop: '8px', padding: '6px 8px', borderRadius: '4px',
                        background: hasOverdue ? '#9B1C1C18' : 'var(--accent-bg)',
                        border: `1px solid ${hasOverdue ? '#9B1C1C33' : 'var(--accent)33'}`,
                      }}>
                        <div style={{ fontSize: '10px', fontWeight: 600, color: hasOverdue ? 'var(--red)' : 'var(--accent)', marginBottom: '2px' }}>
                          {hasOverdue ? '⚠ Scheduling conflict' : '↻ Queue estimate'}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-2)', lineHeight: 1.4 }}>
                          {hasOverdue
                            ? `${occupants.filter(o => o.isOverdue).map(o => o.rakeId).join(', ')} is overdue. Incoming rakes may face a wait.`
                            : minRemaining <= 0
                              ? 'Yard clearing — next rake can enter shortly.'
                              : `Est. ${fmtScaled(minRemaining)} until slot opens for ${approaching[0].rakeId}.`}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* No one approaching */}
                {approaching.length === 0 && occupants.length === 0 && (
                  <div style={{ fontSize: '11px', color: 'var(--text-2)', textAlign: 'center', padding: '4px 0' }}>
                    No rakes within 5km
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── RECENTLY DEPARTED ────────────────────────────────────────
          Last 5 zone_exit activity events — shows which rakes just left,
          when they left, how long they dwelled, and whether they were delayed.
      ── */}
      {recentDepartures.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>
              Recently Departed
            </h2>
            <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>Rakes that exited a yard</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {recentDepartures.map((e, i) => {
              const departed = Boolean(e.wasDelayed);
              const col = departed ? 'var(--red)' : 'var(--green)';
              return (
                <div key={i} style={{
                  display: 'grid',
                  gridTemplateColumns: 'auto 1fr auto auto',
                  alignItems: 'center', gap: '10px',
                  padding: '9px 14px', borderRadius: '6px',
                  background: 'var(--surface)', border: '1px solid var(--border)',
                  borderLeft: `3px solid ${col}`,
                }}>
                  {/* Status dot */}
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: col, flexShrink: 0 }} />

                  {/* Rake + zone */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', fontWeight: 700, color: 'var(--text)' }}>
                        {e.rakeId}
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>← {e.zoneId}</span>
                      {departed && (
                        <span style={{ fontSize: '10px', color: 'var(--red)', fontWeight: 600 }}>Delayed</span>
                      )}
                    </div>
                    {e.dwell != null && (
                      <span style={{ fontSize: '10px', color: 'var(--text-2)', fontFamily: 'IBM Plex Mono, monospace' }}>
                        Dwelled {fmtScaled(e.dwell)}
                      </span>
                    )}
                  </div>

                  {/* Timestamp */}
                  <span style={{ fontSize: '10px', color: 'var(--text-2)', fontFamily: 'IBM Plex Mono, monospace', whiteSpace: 'nowrap' }}>
                    {new Date(e.ts).toLocaleTimeString('en-IN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>

                  {/* "ago" */}
                  <span style={{ fontSize: '10px', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                    {formatDistanceToNow(new Date(e.ts), { addSuffix: true })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── RAKE STATUS GRID ─────────────────────────────────────────
          Sorted by urgency. Each card now shows distance to nearest yard.
      ── */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>Rake Status</h2>
          <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>Sorted by urgency — delayed first</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          {sortedRakes.length === 0 ? (
            <p style={{ gridColumn: '1/-1', fontSize: '12px', color: 'var(--text-2)', margin: 0, padding: '20px 0', textAlign: 'center' }}>
              No rakes — start the API and simulator
            </p>
          ) : sortedRakes.map(r => {
            const col       = r.stale ? 'var(--text-3)' : (STATUS_COLOR[r.status] ?? 'var(--blue)');
            const dwell     = Number(r.dwellSeconds);
            const isDelayed = Boolean(r.is_delayed);
            const isStale   = Boolean(r.stale);
            const distInfo  = rakeDistances[r.rakeId];
            const inTransit = !r.zoneId && !isStale;

            return (
              <div key={r.rakeId} className="card" style={{
                padding: '12px 14px',
                borderLeft: `3px solid ${isDelayed ? 'var(--red)' : isStale ? 'var(--text-3)' : col}`,
                opacity: isStale ? 0.55 : 1,
              }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: col, flexShrink: 0 }} />
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', fontWeight: 700, color: 'var(--text)' }}>
                      {r.rakeId}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    {isDelayed && <Badge label="Delayed" color="var(--red)" />}
                    {isStale   && <Badge label="No signal" color="var(--text-2)" />}
                    {!isDelayed && !isStale && <Badge label={r.status} color={col} />}
                  </div>
                </div>

                {/* Material + source */}
                <div style={{ fontSize: '11px', color: 'var(--text-2)', marginBottom: '6px' }}>
                  {r.material} · {r.source}
                </div>

                {/* Zone or distance-to-nearest */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: r.zoneId ? 'var(--text)' : 'var(--text-2)', fontWeight: r.zoneId ? 500 : 400 }}>
                    {r.zoneId ?? 'In transit'}
                  </span>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    {dwell > 0 && (
                      <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: 'var(--accent)' }}>
                        ⏱{fmtScaled(dwell)}
                      </span>
                    )}
                    {r.speed != null && (
                      <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: 'var(--text-2)' }}>
                        {Number(r.speed).toFixed(0)} km/h
                      </span>
                    )}
                  </div>
                </div>

                {/* Distance to nearest zone (only when in transit) */}
                {inTransit && distInfo && (
                  <div style={{
                    marginTop: '6px', paddingTop: '6px',
                    borderTop: '1px solid var(--border)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <span style={{ fontSize: '10px', color: 'var(--text-2)' }}>
                      Nearest yard:
                    </span>
                    <span style={{ fontSize: '10px', fontFamily: 'IBM Plex Mono, monospace', color: 'var(--blue)', fontWeight: 600 }}>
                      {distInfo.nearest.replace(/-/g, '‑')} · {fmtDist(distInfo.distKm)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── RECENT ALERTS ───────────────────────────────────────────── */}
      {recentAlerts.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>Recent Alerts</h2>
            <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>{alerts.length} total · full list in Alerts page</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {recentAlerts.map(a => {
              const col = a.type === 'delay' ? 'var(--accent)' : a.type === 'idle' ? 'var(--violet)' : 'var(--red)';
              return (
                <div key={a.id} style={{
                  display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '9px 14px', borderRadius: '6px',
                  background: 'var(--surface)', border: '1px solid var(--border)',
                  borderLeft: `3px solid ${col}`,
                }}>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: col, textTransform: 'uppercase', minWidth: '36px' }}>{a.type}</span>
                  <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>{a.rakeId}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.reason}</div>
                    {a.lat != null && a.lng != null && (
                      <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '9px', color: 'var(--text-2)', marginTop: '1px' }}>
                        {Number(a.lat).toFixed(5)}, {Number(a.lng).toFixed(5)}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: '10px', color: 'var(--text-2)', fontFamily: 'IBM Plex Mono, monospace', flexShrink: 0 }}>
                    {formatDistanceToNow(new Date(a.timestamp), { addSuffix: true })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────
function KpiTile({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div className="card" style={{ padding: '10px 12px' }}>
      <div className="label" style={{ marginBottom: '4px', fontSize: '10px' }}>{label}</div>
      {/* key={value} causes React to remount the span when value changes → triggers CSS animation */}
      <div className="val" style={{ fontSize: '20px', fontWeight: 600, color, lineHeight: 1 }}>
        <span key={value} className="value-tick" style={{ display: 'inline-block', transition: 'color 0.5s ease' }}>
          {value}
        </span>
      </div>
      <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '4px', lineHeight: 1.3, transition: 'all 0.4s ease' }}>{sub}</div>
    </div>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span style={{
      fontSize: '10px', fontWeight: 600, padding: '1px 7px', borderRadius: '4px',
      color, background: 'var(--surface2)', border: `1px solid ${color}33`,
      textTransform: 'capitalize',
    }}>
      {label}
    </span>
  );
}
