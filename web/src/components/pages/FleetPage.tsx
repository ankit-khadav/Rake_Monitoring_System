import { useState, useMemo } from 'react';
import type { Rake } from '../../types';

type SFilter = 'all' | Rake['status'];
type SK = 'rakeId' | 'priority' | 'dwellSeconds' | 'idleSeconds';
type SD = 'asc' | 'desc';

const SCOL: Record<string, string> = {
  inbound:    'var(--blue)', loading:    'var(--accent)',
  unloading:  'var(--violet)', dispatched: 'var(--green)',
};
const fd = (s: number) => !s ? '—' : Math.floor(s / 60) ? `${Math.floor(s/60)}m ${s%60}s` : `${s}s`;
const fe = (v: string | null) => v ? new Date(v).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

interface Props { rakes: Rake[] }

export default function FleetPage({ rakes }: Props) {
  const [q,  setQ]  = useState('');
  const [sf, setSf] = useState<SFilter>('all');
  const [sk, setSk] = useState<SK>('priority');
  const [sd, setSd] = useState<SD>('asc');

  const FILTERS: SFilter[] = ['all', 'inbound', 'loading', 'unloading', 'dispatched'];

  const rows = useMemo(() => {
    let list = rakes;
    if (sf !== 'all') list = list.filter(r => r.status === sf);
    if (q.trim()) {
      const lo = q.toLowerCase();
      list = list.filter(r =>
        r.rakeId.toLowerCase().includes(lo) || r.material.toLowerCase().includes(lo) ||
        r.source.toLowerCase().includes(lo) || (r.zoneId ?? '').toLowerCase().includes(lo)
      );
    }
    return [...list].sort((a, b) => {
      const c = sk === 'rakeId' ? a.rakeId.localeCompare(b.rakeId) : Number(a[sk]) - Number(b[sk]);
      return sd === 'asc' ? c : -c;
    });
  }, [rakes, sf, q, sk, sd]);

  // Summary counts for the header bar
  const active   = rakes.filter(r => !r.stale).length;
  const delayed  = rakes.filter(r => r.is_delayed).length;
  const inZone   = rakes.filter(r => r.zoneId).length;

  function SortTh({ k, label }: { k: SK; label: string }) {
    const active = sk === k;
    return (
      <th
        onClick={() => { if (sk === k) setSd(d => d === 'asc' ? 'desc' : 'asc'); else { setSk(k); setSd(k === 'dwellSeconds' || k === 'idleSeconds' ? 'desc' : 'asc'); } }}
        style={{ padding: '0 14px 10px', textAlign: 'left', fontSize: '11px', fontWeight: 600,
          color: active ? 'var(--accent)' : 'var(--text-2)', cursor: 'pointer', userSelect: 'none',
          borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}
      >
        {label} {active ? (sd === 'asc' ? '↑' : '↓') : ''}
      </th>
    );
  }

  const Th = ({ label }: { label: string }) => (
    <th style={{ padding: '0 14px 10px', textAlign: 'left', fontSize: '11px', fontWeight: 600,
      color: 'var(--text-2)', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
      {label}
    </th>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', fontFamily: "'IBM Plex Sans', sans-serif" }}>

      {/* ── Header ── */}
      <div style={{ padding: '20px 28px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>Fleet</h1>
            <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-2)' }}>All rakes — current status, ETA and dwell times</p>
          </div>
          {/* Quick summary pills */}
          <div style={{ display: 'flex', gap: '8px' }}>
            {[
              { label: `${rakes.length} total`,   color: 'var(--text-2)'  },
              { label: `${active} active`,         color: 'var(--blue)'   },
              { label: `${inZone} in zone`,        color: 'var(--green)'  },
              { label: `${delayed} delayed`,       color: delayed > 0 ? 'var(--red)' : 'var(--text-2)' },
            ].map(p => (
              <span key={p.label} style={{
                fontSize: '11px', fontWeight: 500, padding: '3px 10px',
                borderRadius: '4px', background: 'var(--surface2)',
                border: '1px solid var(--border)', color: p.color,
              }}>{p.label}</span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Controls ── */}
      <div style={{ padding: '12px 28px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', gap: '12px', alignItems: 'center' }}>
        <input
          className="input" style={{ width: '280px' }}
          type="text" placeholder="Search by Rake ID, material, source or zone…"
          value={q} onChange={e => setQ(e.target.value)}
        />
        <div style={{ display: 'flex', gap: '5px' }}>
          {FILTERS.map(s => {
            const a = sf === s;
            return (
              <button key={s} onClick={() => setSf(s)} style={{
                fontSize: '12px', fontWeight: a ? 600 : 400,
                fontFamily: "'IBM Plex Sans', sans-serif",
                padding: '5px 12px', borderRadius: '5px', cursor: 'pointer',
                color: a ? 'var(--surface)' : 'var(--text-2)',
                background: a ? 'var(--accent)' : 'var(--surface2)',
                border: `1px solid ${a ? 'var(--accent)' : 'var(--border)'}`,
              }}>
                {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            );
          })}
        </div>
        <span style={{ fontSize: '12px', color: 'var(--text-2)', marginLeft: 'auto' }}>{rows.length} of {rakes.length} rakes</span>
      </div>

      {/* ── Full-width table ── */}
      <div style={{ flex: 1, overflowY: 'auto', background: 'var(--bg)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead style={{ position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 5 }}>
            <tr>
              <SortTh k="rakeId"       label="Rake ID" />
              <Th label="Material" />
              <Th label="Source" />
              <Th label="ETA" />
              <Th label="Status" />
              <Th label="Current Zone" />
              <SortTh k="dwellSeconds" label="Dwell" />
              <SortTh k="idleSeconds"  label="Idle" />
              <Th label="Speed" />
              <SortTh k="priority"     label="Priority" />
              <Th label="Flags" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={11} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-2)', fontSize: '13px' }}>
                No rakes match your filter
              </td></tr>
            ) : rows.map((r, i) => {
              const col   = r.stale ? 'var(--text-3)' : (SCOL[r.status] ?? 'var(--blue)');
              const dwell = Number(r.dwellSeconds);
              return (
                <tr key={r.rakeId} style={{
                  borderBottom: '1px solid var(--border)',
                  background: i % 2 ? 'transparent' : 'rgba(128,128,128,0.02)',
                  opacity: r.stale ? 0.5 : 1,
                }}>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: col, flexShrink: 0 }} />
                      <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', fontWeight: 600, color: 'var(--text)' }}>{r.rakeId}</span>
                    </div>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ fontSize: '12px', color: 'var(--text)', fontWeight: 500 }}>{r.material}</div>
                    <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '1px' }}>{r.quantity} units</div>
                  </td>
                  <td style={{ padding: '10px 14px', fontSize: '12px', color: 'var(--text)' }}>{r.source}</td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', color: 'var(--text-2)' }}>{fe(r.eta)}</span>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{
                      fontSize: '11px', fontWeight: 600, padding: '2px 8px',
                      borderRadius: '4px', color: col,
                      background: 'var(--surface2)', border: `1px solid ${col}33`,
                    }}>{r.status}</span>
                  </td>
                  <td style={{ padding: '10px 14px', fontSize: '12px', color: r.zoneId ? 'var(--text)' : 'var(--text-2)' }}>
                    {r.zoneId ?? <em style={{ fontStyle: 'normal', opacity: 0.5 }}>Transit</em>}
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: dwell > 0 ? 'var(--accent)' : 'var(--text-2)' }}>{fd(dwell)}</span>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: Number(r.idleSeconds) > 0 ? 'var(--violet)' : 'var(--text-2)' }}>{fd(Number(r.idleSeconds))}</span>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: 'var(--text-2)' }}>
                      {r.speed != null ? `${Number(r.speed).toFixed(0)} km/h` : '—'}
                    </span>
                  </td>
                  <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: 'var(--text)' }}>{r.priority}</span>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {r.is_delayed ? <span style={{ fontSize: '10px', color: 'var(--red)', fontWeight: 600 }}>Delayed</span> : null}
                      {r.stale      ? <span style={{ fontSize: '10px', color: 'var(--text-2)', fontWeight: 600 }}>Stale</span> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
