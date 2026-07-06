import { useState, useMemo } from 'react';
import { MapContainer, TileLayer } from 'react-leaflet';
import ZoneLayer from './map/ZoneLayer';
import BoundsController from './map/BoundsController';
import PlaybackMarkerLayer from './playback/PlaybackMarkerLayer';
import PlaybackTrailLayer from './playback/PlaybackTrailLayer';
import { usePlayback } from '../hooks/usePlayback';
import { fetchPositions, fetchEvents } from '../api';
import type { Rake, ZoneFeatureCollection, Position, ZoneEvent, RakeSummary } from '../types';
import type { Theme } from './TopBar';

// ── Helpers ──────────────────────────────────────────────────────
function toDatetimeLocal(d: Date): string {
  const z = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}
function groupByRake(positions: Position[]): Map<string, Position[]> {
  const map = new Map<string, Position[]>();
  for (const p of positions) {
    const arr = map.get(p.rakeId) ?? [];
    arr.push(p);
    map.set(p.rakeId, arr);
  }
  map.forEach(arr => arr.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()));
  return map;
}
function fmt(secs: number | null | undefined): string {
  const s = Number(secs ?? 0);
  if (!s || isNaN(s) || s <= 0) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}
function fmtTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso instanceof Date ? iso : iso).toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

const TILES = {
  dark:  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
};

// ── Props ─────────────────────────────────────────────────────────
interface Props {
  zones: ZoneFeatureCollection | null;
  rakes: Rake[];
  theme?: Theme;
}

export default function PlaybackView({ zones, rakes, theme = 'light' }: Props) {
  const [startStr,     setStartStr]     = useState(() => toDatetimeLocal(new Date(Date.now() - 3_600_000)));
  const [endStr,       setEndStr]       = useState(() => toDatetimeLocal(new Date()));
  const [selectedRake, setSelectedRake] = useState('');
  const [rawPositions, setRawPositions] = useState<Position[]>([]);
  const [events,       setEvents]       = useState<ZoneEvent[]>([]);
  const [summary,      setSummary]      = useState<RakeSummary[]>([]);
  const [loading,      setLoading]      = useState(false);
  const [activeTab,    setActiveTab]    = useState<'timeline' | 'summary'>('timeline');
  const [autoLoaded,   setAutoLoaded]   = useState(false);

  const positionsMap = useMemo(() => groupByRake(rawPositions), [rawPositions]);
  const engine       = usePlayback(positionsMap);

  // Auto-load last hour on first open
  useMemo(() => {
    if (!autoLoaded && rakes.length > 0) {
      setAutoLoaded(true);
      void handleLoad();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rakes.length, autoLoaded]);

  async function handleLoad() {
    if (!startStr || !endStr) return;
    engine.pause();
    setLoading(true);
    try {
      const start = new Date(startStr).toISOString();
      const end   = new Date(endStr).toISOString();
      const ids   = selectedRake ? [selectedRake] : rakes.map(r => r.rakeId);
      if (ids.length === 0) return;

      // Fetch positions (map animation) + events (evidence log) in parallel
      const [posArrays, evData] = await Promise.all([
        Promise.all(ids.map(id => fetchPositions(id, start, end).catch(() => [] as Position[]))),
        fetchEvents(start, end, selectedRake || undefined).catch(() => ({ events: [], summary: [] })),
      ]);

      // MySQL DECIMAL columns come back as strings → parse to numbers
      // so Leaflet receives numbers not "21.1520-0.003" string concatenation
      setRawPositions(posArrays.flat().map(p => ({
        ...p,
        lat:   Number(p.lat),
        lng:   Number(p.lng),
        speed: Number(p.speed ?? 0),
      })));
      setEvents(evData.events);
      setSummary(evData.summary);
    } finally {
      setLoading(false);
    }
  }

  const totalPositions = rawPositions.length;
  const hasData        = totalPositions > 0;

  // Stats from evidence data
  const totalDelays  = events.filter(e => Number(e.isDelayed) === 1).length;
  const completedEvt = events.filter(e => e.exitAt != null).length;

  return (
    <div style={{ display: 'flex', height: '100%', fontFamily: "'IBM Plex Sans', sans-serif" }}>

      {/* ── LEFT: Playback map (55%) ── */}
      <div style={{ flex: '0 0 55%', position: 'relative', borderRight: '1px solid var(--border)' }}>
        {/* Map label */}
        <div style={{
          position: 'absolute', top: 8, left: 8, zIndex: 500,
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: '4px', padding: '3px 8px',
          fontSize: '10px', fontWeight: 600, color: 'var(--text-2)',
        }}>
          {hasData
            ? `Replaying ${positionsMap.size} rake${positionsMap.size !== 1 ? 's' : ''} · ${totalPositions.toLocaleString()} pings`
            : 'No data loaded'}
        </div>

        <MapContainer
          center={[21.145, 79.095]} zoom={14}
          style={{ height: '100%', width: '100%' }}
          className="z-0"
        >
          <TileLayer key={theme} url={TILES[theme]}
            attribution='&copy; OpenStreetMap &copy; CARTO' subdomains="abcd" maxZoom={20} />
          <BoundsController zones={zones} />
          <ZoneLayer zones={zones} />
          {hasData && (
            <>
              <PlaybackTrailLayer  positionsMap={positionsMap} currentTime={engine.currentTime} />
              <PlaybackMarkerLayer positionsMap={positionsMap} currentTime={engine.currentTime} />
            </>
          )}
        </MapContainer>

        {/* Empty state overlay */}
        {!hasData && !loading && (
          <div style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
            justifyContent: 'center', pointerEvents: 'none', zIndex: 10,
          }}>
            <div style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: '8px', padding: '20px 28px', textAlign: 'center',
            }}>
              <div style={{ fontSize: '28px', marginBottom: '8px' }}>⏮</div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>Evidence Playback</div>
              <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '4px' }}>
                Select a time window and click Load
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── RIGHT: Evidence Panel (45%) ── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--surface)', overflow: 'hidden' }}>

        {/* Panel header */}
        <div style={{ padding: '16px 20px 12px', borderBottom: '1px solid var(--border)' }}>
          <h1 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>
            Evidence Playback
          </h1>
          <p style={{ margin: '2px 0 0', fontSize: '11px', color: 'var(--text-2)' }}>
            Historical record of zone visits, dwell times and delay incidents
          </p>
        </div>

        {/* Time range + controls */}
        <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '3px' }}>From</div>
              <input className="input" style={{ width: '100%' }} type="datetime-local"
                value={startStr} onChange={e => setStartStr(e.target.value)} />
            </div>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-2)', marginBottom: '3px' }}>To</div>
              <input className="input" style={{ width: '100%' }} type="datetime-local"
                value={endStr} onChange={e => setEndStr(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="input" style={{ flex: 1, minWidth: '140px' }}
              value={selectedRake} onChange={e => setSelectedRake(e.target.value)}>
              <option value="">All Rakes</option>
              {rakes.map(r => <option key={r.rakeId} value={r.rakeId}>{r.rakeId} — {r.material}</option>)}
            </select>
            {/* Quick preset buttons */}
            {[
              { label: '30m', mins: 30 },
              { label: '1h',  mins: 60 },
              { label: '3h',  mins: 180 },
            ].map(({ label, mins }) => (
              <button key={label} onClick={() => {
                const now = new Date();
                setEndStr(toDatetimeLocal(now));
                setStartStr(toDatetimeLocal(new Date(now.getTime() - mins * 60_000)));
              }} style={{
                padding: '5px 10px', fontSize: '11px', fontWeight: 500,
                fontFamily: "'IBM Plex Sans', sans-serif", borderRadius: '5px', cursor: 'pointer',
                color: 'var(--text-2)', background: 'var(--surface2)',
                border: '1px solid var(--border)',
              }}>{label}</button>
            ))}
            <button onClick={handleLoad} disabled={loading || !startStr || !endStr}
              style={{
                padding: '7px 14px', fontSize: '12px', fontWeight: 600,
                fontFamily: "'IBM Plex Sans', sans-serif", borderRadius: '5px', cursor: 'pointer',
                color: 'var(--surface)', background: 'var(--accent)',
                border: '1px solid var(--accent)', opacity: loading ? 0.6 : 1,
              }}>
              {loading ? 'Loading…' : '↓ Load'}
            </button>
          </div>

          {/* Playback transport — only when data loaded */}
          {hasData && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button onClick={engine.playing ? engine.pause : engine.play}
                style={{
                  width: '30px', height: '30px', borderRadius: '5px', cursor: 'pointer',
                  background: 'var(--surface2)', border: '1px solid var(--border)',
                  fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                }}>
                {engine.playing ? '⏸' : '▶'}
              </button>
              {([1, 2, 5] as const).map(s => (
                <button key={s} onClick={() => engine.setSpeed(s)}
                  style={{
                    fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '4px',
                    cursor: 'pointer', fontFamily: "'IBM Plex Mono', monospace",
                    color: engine.speed === s ? 'var(--surface)' : 'var(--text-2)',
                    background: engine.speed === s ? 'var(--accent)' : 'var(--surface2)',
                    border: `1px solid ${engine.speed === s ? 'var(--accent)' : 'var(--border)'}`,
                  }}>
                  {s}×
                </button>
              ))}
              <input type="range" min={0} max={10_000}
                value={Math.round(engine.progress * 10_000)}
                onChange={e => engine.seek(Number(e.target.value) / 10_000)}
                style={{ flex: 1, height: '4px' }} />
              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: 'var(--text-2)', flexShrink: 0 }}>
                {engine.currentTime > 0
                  ? new Date(engine.currentTime).toLocaleTimeString('en-IN', { hour12: false })
                  : '—:—:—'}
              </span>
            </div>
          )}
        </div>

        {/* Evidence summary chips */}
        {hasData && (
          <div style={{ padding: '8px 20px', borderBottom: '1px solid var(--border)', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Chip label="Zone visits" value={String(events.length)} />
            <Chip label="Completed" value={String(completedEvt)} />
            <Chip label="Delayed" value={String(totalDelays)} color={totalDelays > 0 ? 'var(--red)' : 'var(--green)'} />
            <Chip label="Rakes" value={String(positionsMap.size)} />
          </div>
        )}

        {/* Tabs */}
        {hasData && (
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', padding: '0 20px' }}>
            {([
              { id: 'timeline' as const, label: `Timeline (${events.length})` },
              { id: 'summary'  as const, label: `Rake Summary (${summary.length})` },
            ]).map(t => (
              <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
                padding: '9px 12px 8px', fontSize: '12px', fontWeight: activeTab === t.id ? 600 : 400,
                fontFamily: "'IBM Plex Sans', sans-serif",
                color: activeTab === t.id ? 'var(--text)' : 'var(--text-2)',
                background: 'transparent', border: 'none', cursor: 'pointer',
                borderBottom: activeTab === t.id ? '2px solid var(--accent)' : '2px solid transparent',
                marginBottom: '-1px', transition: 'all 0.12s',
              }}>
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* Content area */}
        <div style={{ flex: 1, overflowY: 'auto' }}>

          {/* ── TIMELINE TAB ── */}
          {(!hasData || activeTab === 'timeline') && (
            <>
              {!hasData ? (
                <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', marginBottom: '8px' }}>🗂</div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>No evidence loaded</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '4px' }}>
                    Pick a time range and click Load to review historical zone activity
                  </div>
                </div>
              ) : events.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>No zone events in this time window</div>
                </div>
              ) : (
                <ul style={{ margin: 0, padding: '8px 0', listStyle: 'none' }}>
                  {events.map((e, i) => {
                    const delayed  = Number(e.isDelayed) === 1;
                    const complete = e.exitAt != null;
                    const accentC  = delayed ? 'var(--red)' : complete ? 'var(--green)' : 'var(--blue)';

                    return (
                      <li key={e.id ?? i} style={{
                        display: 'flex', gap: '10px', padding: '8px 20px',
                        borderBottom: '1px solid var(--border)',
                        borderLeft: `3px solid ${accentC}`,
                        background: delayed ? 'rgba(185,28,28,0.04)' : 'transparent',
                      }}>
                        {/* Timeline dot */}
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '3px' }}>
                          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: accentC, flexShrink: 0 }} />
                          {complete && <div style={{ width: '1px', flex: 1, background: 'var(--border)', marginTop: '3px' }} />}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          {/* Header */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '2px' }}>
                            <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', fontWeight: 700, color: 'var(--text)' }}>
                              {e.rakeId}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>→</span>
                            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text)' }}>{e.zoneName}</span>
                            {delayed && (
                              <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--red)', background: 'rgba(185,28,28,0.1)', padding: '1px 6px', borderRadius: '3px' }}>
                                ⚠ DELAYED
                              </span>
                            )}
                          </div>

                          {/* Times */}
                          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                            <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: 'var(--text-2)' }}>
                              In: {fmtTime(e.entryAt)}
                            </span>
                            {e.exitAt && (
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: 'var(--text-2)' }}>
                                Out: {fmtTime(e.exitAt)}
                              </span>
                            )}
                            {e.dwellSeconds != null && e.dwellSeconds > 0 && (
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '10px', color: delayed ? 'var(--red)' : 'var(--accent)', fontWeight: 600 }}>
                                {fmt(e.dwellSeconds)} dwell
                              </span>
                            )}
                            {!e.exitAt && (
                              <span style={{ fontSize: '10px', color: 'var(--blue)', fontWeight: 600 }}>Still inside</span>
                            )}
                          </div>

                          {/* Material */}
                          {e.material && (
                            <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '1px' }}>
                              {e.material} · {e.source}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {/* ── SUMMARY TAB ── */}
          {hasData && activeTab === 'summary' && (
            <div style={{ padding: '16px 20px' }}>
              {summary.length === 0 ? (
                <p style={{ fontSize: '12px', color: 'var(--text-2)', textAlign: 'center', padding: '20px 0' }}>
                  No completed zone visits in this window
                </p>
              ) : (
                <>
                  <p style={{ margin: '0 0 12px', fontSize: '11px', color: 'var(--text-2)' }}>
                    Summary of completed zone visits — only exits recorded
                  </p>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)' }}>
                        {['Rake', 'Material', 'Visits', 'Avg Dwell', 'Max Dwell', 'Delays', 'Idle'].map(h => (
                          <th key={h} style={{ padding: '0 10px 8px', textAlign: 'left', fontSize: '10px', fontWeight: 600, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {summary.map((s, i) => {
                        const hasDelays = Number(s.delayedVisits) > 0;
                        return (
                          <tr key={s.rakeId} style={{ borderBottom: '1px solid var(--border)', background: i % 2 ? 'transparent' : 'rgba(128,128,128,0.02)' }}>
                            <td style={{ padding: '8px 10px' }}>
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700, fontSize: '11px', color: 'var(--text)' }}>{s.rakeId}</span>
                            </td>
                            <td style={{ padding: '8px 10px', fontSize: '11px', color: 'var(--text-2)' }}>{s.material ?? '—'}</td>
                            <td style={{ padding: '8px 10px' }}>
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>{s.visits}</span>
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', color: 'var(--accent)' }}>{fmt(Number(s.avgDwellSecs))}</span>
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', color: hasDelays ? 'var(--red)' : 'var(--text-2)' }}>{fmt(Number(s.maxDwellSecs))}</span>
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              {Number(s.delayedVisits) > 0 ? (
                                <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', fontWeight: 700, color: 'var(--red)' }}>
                                  ⚠ {s.delayedVisits}
                                </span>
                              ) : (
                                <span style={{ fontSize: '11px', color: 'var(--green)', fontWeight: 600 }}>✓ 0</span>
                              )}
                            </td>
                            <td style={{ padding: '8px 10px' }}>
                              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', color: 'var(--violet)' }}>{fmt(Number(s.totalIdleSecs))}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Chip ──────────────────────────────────────────────────────────
function Chip({ label, value, color = 'var(--text-2)' }: { label: string; value: string; color?: string }) {
  return (
    <span style={{
      fontSize: '11px', padding: '3px 10px', borderRadius: '4px',
      background: 'var(--surface2)', border: '1px solid var(--border)',
      display: 'inline-flex', gap: '5px',
    }}>
      <span style={{ color: 'var(--text-2)' }}>{label}</span>
      <span style={{ color, fontFamily: 'IBM Plex Mono, monospace', fontWeight: 600 }}>{value}</span>
    </span>
  );
}
