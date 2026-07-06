import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import type { AlertItem, AlertType, ActivityEvent } from '../../types';

const SEV: Record<AlertType, { color: string; label: string }> = {
  delay: { color: 'var(--accent)', label: 'Delay'  },
  idle:  { color: 'var(--violet)', label: 'Idle'   },
  stale: { color: 'var(--red)',    label: 'Stale'  },
};
const ACT: Record<ActivityEvent['type'], { color: string; symbol: string; label: string }> = {
  zone_entry: { color: 'var(--green)',  symbol: '↗', label: 'Entered' },
  zone_exit:  { color: 'var(--blue)',   symbol: '↙', label: 'Exited'  },
  delay:      { color: 'var(--accent)', symbol: '⚠', label: 'Delayed' },
  stale:      { color: 'var(--text-2)', symbol: '○', label: 'Stale'   },
};

type AlertFilter = 'all' | AlertType;

interface Props { alerts: AlertItem[]; activityLog: ActivityEvent[] }

export default function AlertsPage({ alerts, activityLog }: Props) {
  const [af, setAf] = useState<AlertFilter>('all');

  const filteredAlerts = af === 'all' ? alerts : alerts.filter(a => a.type === af);

  const counts = {
    delay: alerts.filter(a => a.type === 'delay').length,
    idle:  alerts.filter(a => a.type === 'idle').length,
    stale: alerts.filter(a => a.type === 'stale').length,
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', fontFamily: "'IBM Plex Sans', sans-serif" }}>

      {/* ── Header ── */}
      <div style={{ padding: '20px 28px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>Alerts</h1>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-2)' }}>Delay, idle and signal-loss events</p>
          </div>
          {/* Count pills */}
          <div style={{ display: 'flex', gap: '8px' }}>
            {(Object.entries(counts) as [AlertType, number][]).map(([type, n]) => (
              <span key={type} style={{
                fontSize: '11px', fontWeight: 500, padding: '3px 10px',
                borderRadius: '4px', background: 'var(--surface2)',
                border: '1px solid var(--border)',
                color: n > 0 ? SEV[type].color : 'var(--text-2)',
              }}>
                {SEV[type].label}: {n}
              </span>
            ))}
          </div>
        </div>

        {/* Filter tabs */}
        <div style={{ display: 'flex', gap: '5px', marginTop: '14px' }}>
          {(['all', 'delay', 'idle', 'stale'] as AlertFilter[]).map(f => {
            const a = af === f;
            return (
              <button key={f} onClick={() => setAf(f)} style={{
                fontSize: '12px', fontWeight: a ? 600 : 400, fontFamily: "'IBM Plex Sans', sans-serif",
                padding: '5px 12px', borderRadius: '5px', cursor: 'pointer',
                color: a ? 'var(--surface)' : 'var(--text-2)',
                background: a ? 'var(--accent)' : 'var(--surface2)',
                border: `1px solid ${a ? 'var(--accent)' : 'var(--border)'}`,
              }}>
                {f === 'all' ? `All (${alerts.length})` : SEV[f as AlertType].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Two-column body ── */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>

        {/* LEFT: Alert list */}
        <div style={{ display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border)', overflow: 'hidden' }}>
          <div style={{ padding: '12px 20px 8px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>
              {filteredAlerts.length} alert{filteredAlerts.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {filteredAlerts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                <div style={{ fontSize: '28px', marginBottom: '10px' }}>✓</div>
                <div style={{ fontSize: '13px', color: 'var(--text-2)', fontWeight: 500 }}>No alerts</div>
                <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '4px' }}>System running normally</div>
              </div>
            ) : filteredAlerts.map(a => {
              const sv = SEV[a.type];
              return (
                <div key={a.id} style={{
                  padding: '12px 20px', borderBottom: '1px solid var(--border)',
                  borderLeft: `3px solid ${sv.color}`,
                  background: a.isLive ? 'var(--accent-bg)' : 'transparent',
                }}>
                  {/* Header row */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span style={{
                      fontSize: '11px', fontWeight: 600, padding: '1px 8px', borderRadius: '4px',
                      color: sv.color, background: 'var(--surface2)', border: `1px solid ${sv.color}33`,
                    }}>{sv.label}</span>
                    {a.isLive && (
                      <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--blue)', padding: '1px 6px',
                        borderRadius: '4px', background: 'var(--surface2)', border: '1px solid var(--blue)33' }}>Live</span>
                    )}
                    <span style={{ marginLeft: 'auto', fontSize: '11px', color: 'var(--text-2)', fontFamily: 'IBM Plex Mono, monospace' }}>
                      {formatDistanceToNow(new Date(a.timestamp), { addSuffix: true })}
                    </span>
                  </div>
                  {/* Rake + zone */}
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '3px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>
                      {a.rakeId}
                    </span>
                    {a.zoneId && <span style={{ fontSize: '11px', color: 'var(--text-2)' }}>· {a.zoneId}</span>}
                    {a.valueSeconds != null && a.valueSeconds > 0 && (
                      <span style={{ fontSize: '10px', color: sv.color, fontFamily: 'IBM Plex Mono, monospace', marginLeft: '4px' }}>
                        +{Math.floor(a.valueSeconds / 60)}m {a.valueSeconds % 60}s in zone
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-2)', lineHeight: 1.4, marginBottom: '3px' }}>{a.reason}</div>
                  {/* GPS position at time of alert */}
                  {a.lat != null && a.lng != null && (
                    <div style={{
                      fontSize: '10px', fontFamily: 'IBM Plex Mono, monospace',
                      color: 'var(--text-2)', display: 'flex', gap: '8px', alignItems: 'center',
                    }}>
                      <span style={{ color: 'var(--blue)', fontWeight: 500 }}>📍</span>
                      <span>lat {Number(a.lat).toFixed(5)}</span>
                      <span>lng {Number(a.lng).toFixed(5)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Activity log */}
        <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '12px 20px 8px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>
              Backend Activity
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-2)', marginLeft: '8px' }}>
              {activityLog.length} events
            </span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {activityLog.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                <div style={{ fontSize: '28px', marginBottom: '10px' }}>◎</div>
                <div style={{ fontSize: '13px', color: 'var(--text-2)', fontWeight: 500 }}>Waiting for events</div>
                <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '4px' }}>Start the simulator to see zone activity</div>
              </div>
            ) : activityLog.map((e, i) => {
              const ac = ACT[e.type] ?? ACT.zone_entry;
              return (
                <div key={i} style={{
                  display: 'flex', alignItems: 'flex-start', gap: '12px',
                  padding: '10px 20px', borderBottom: '1px solid var(--border)',
                }}>
                  {/* Icon circle */}
                  <div style={{
                    width: '26px', height: '26px', borderRadius: '50%', flexShrink: 0,
                    background: 'var(--surface2)', border: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '12px', color: ac.color, marginTop: '1px',
                  }}>
                    {ac.symbol}
                  </div>
                  {/* Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 600, color: ac.color }}>{ac.label}</span>
                      {e.rakeId && (
                        <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', fontWeight: 600, color: 'var(--text)' }}>
                          {e.rakeId}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-2)', lineHeight: 1.4 }}>{e.detail}</div>
                    {e.lat != null && e.lng != null && (
                      <div style={{ fontSize: '9px', fontFamily: 'IBM Plex Mono, monospace', color: 'var(--text-2)', marginTop: '2px' }}>
                        📍 {Number(e.lat).toFixed(5)}, {Number(e.lng).toFixed(5)}
                      </div>
                    )}
                    <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '2px', fontFamily: 'IBM Plex Mono, monospace' }}>
                      {formatDistanceToNow(new Date(e.ts), { addSuffix: true })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
