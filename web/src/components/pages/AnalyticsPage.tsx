import { useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, PieChart, Pie,
} from 'recharts';
import type { KPIs, TatBucket, IdleByZone, Rake } from '../../types';
import { fmtScaled, SCALE } from '../../utils/scale';
import type { Theme } from '../TopBar';

const PALETTE = ['#B45309', '#1E40AF', '#065F46', '#4C1D95', '#9B1C1C'];

function getTip(theme: Theme) {
  return {
    background:   theme === 'dark' ? '#111420' : '#FAFAF8',
    border:       `1px solid ${theme === 'dark' ? '#252A3E' : '#D8D3CB'}`,
    color:        theme === 'dark' ? '#C8D0DC' : '#1A1814',
    fontSize:     11, fontFamily: 'IBM Plex Mono, monospace', borderRadius: '5px',
  };
}

const fmt = (n: number | null | undefined): string => {
  const s = Number(n ?? 0);
  if (!s || isNaN(s) || s <= 0) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};

interface Props { tatDist: TatBucket[]; idleByZone: IdleByZone[]; kpis: KPIs | null; rakes: Rake[]; theme: Theme }

export default function AnalyticsPage({ tatDist, idleByZone, kpis, rakes, theme }: Props) {
  const tip    = getTip(theme);
  const axTick = { fill: 'var(--text-2)' as string, fontSize: 10, fontFamily: 'IBM Plex Mono' };

  const zoneOcc = useMemo(() => {
    const m: Record<string, number> = {};
    rakes.forEach(r => { if (r.zoneId) m[r.zoneId] = (m[r.zoneId] ?? 0) + 1; });
    return Object.entries(m).map(([name, count]) => ({ name, count }));
  }, [rakes]);

  const statusData = useMemo(() => {
    const m: Record<string, number> = {};
    rakes.forEach(r => { m[r.status] = (m[r.status] ?? 0) + 1; });
    return Object.entries(m).map(([name, value]) => ({ name, value }));
  }, [rakes]);

  // Scale chart values so axes show realistic minutes (×SCALE)
  const idleMin = idleByZone.map(z => ({
    name: z.zoneId, value: Math.round(Number(z.idleSeconds) * SCALE / 60),
  }));

  const tatDwells = rakes.map(r => ({
    name: r.rakeId,
    dwell: Math.round(Number(r.dwellSeconds) * SCALE / 60),
    idle:  Math.round(Number(r.idleSeconds)  * SCALE / 60),
  })).filter(r => r.dwell > 0 || r.idle > 0);

  const avg      = Number(kpis?.avgTatSeconds ?? 0);
  const baseline = Number(kpis?.baselineTatSeconds ?? 0);
  const diff     = avg - baseline;
  const pct      = baseline > 0 ? Math.abs(Math.round(diff / baseline * 100)) : 0;

  return (
    <div style={{ height: '100%', overflowY: 'auto', fontFamily: "'IBM Plex Sans', sans-serif" }}>

      {/* ── Header ── */}
      <div style={{ padding: '20px 28px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', position: 'sticky', top: 0, zIndex: 10 }}>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>Analytics</h1>
        <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-2)' }}>TAT performance, zone efficiency and fleet breakdown</p>
      </div>

      <div style={{ padding: '20px 28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>

        {/* ── Summary stat row ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
          {[
            { label: 'Avg TAT Today',    value: fmtScaled(kpis?.avgTatSeconds),
              sub: baseline > 0 && avg > 0 ? `${diff > 60 ? '↑' : '↓'}${pct}% vs baseline` : 'no comparison yet',
              color: diff > 60 ? 'var(--red)' : 'var(--accent)' },
            { label: 'Baseline TAT',     value: fmtScaled(kpis?.baselineTatSeconds), sub: 'historical average', color: 'var(--text-2)' },
            { label: 'Total Idle Today', value: fmtScaled(kpis?.totalIdleSeconds),   sub: 'across all zones',  color: 'var(--violet)' },
            { label: 'Delayed Rakes',    value: String(kpis?.delayedCount ?? '—'), sub: 'currently over dwell limit',
              color: Number(kpis?.delayedCount) > 0 ? 'var(--red)' : 'var(--green)' },
          ].map(s => (
            <div key={s.label} className="card" style={{ padding: '14px 16px' }}>
              <div className="label" style={{ marginBottom: '5px' }}>{s.label}</div>
              <div className="val" style={{ fontSize: '22px', fontWeight: 600, color: s.color, lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-2)', marginTop: '5px' }}>{s.sub}</div>
            </div>
          ))}
        </div>

        {/* ── Chart grid (2x2) ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>

          {/* TAT Distribution */}
          <ChartCard title="TAT Distribution" sub="Completed zone events by duration bucket">
            {tatDist.every(b => b.count === 0)
              ? <Empty text="No completed events — waiting for rakes to exit zones" />
              : <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={tatDist} margin={{ top: 4, right: 4, bottom: 4, left: -18 }}>
                    <XAxis dataKey="bucket" tick={axTick} axisLine={false} tickLine={false} />
                    <YAxis tick={axTick} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={tip} cursor={{ fill: 'var(--accent-bg)' }} />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={40}>
                      {tatDist.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} fillOpacity={0.88} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
            }
          </ChartCard>

          {/* Idle by Zone */}
          <ChartCard title="Idle Time by Zone" sub="Total idle minutes per yard today">
            {idleMin.length === 0
              ? <Empty text="No idle data yet" />
              : <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={idleMin} margin={{ top: 4, right: 4, bottom: 4, left: -18 }}>
                    <XAxis dataKey="name" tick={{ ...axTick, fontSize: 9 }} axisLine={false} tickLine={false} />
                    <YAxis tick={axTick} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v: unknown) => [`${v}m`, 'Idle']} contentStyle={tip} cursor={{ fill: 'var(--accent-bg)' }} />
                    <Bar dataKey="value" fill="var(--violet)" fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
            }
          </ChartCard>

          {/* Zone Occupancy */}
          <ChartCard title="Live Zone Occupancy" sub="Number of rakes currently inside each zone">
            {zoneOcc.length === 0
              ? <Empty text="No rakes inside zones right now" />
              : <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={zoneOcc} margin={{ top: 4, right: 4, bottom: 4, left: -18 }}>
                    <XAxis dataKey="name" tick={{ ...axTick, fontSize: 9 }} axisLine={false} tickLine={false} />
                    <YAxis tick={axTick} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={tip} cursor={{ fill: 'var(--accent-bg)' }} />
                    <Bar dataKey="count" fill="var(--green)" fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
            }
          </ChartCard>

          {/* Status Breakdown */}
          <ChartCard title="Fleet Status" sub="Operational status distribution">
            {statusData.length === 0
              ? <Empty text="No rakes loaded" />
              : <div style={{ display: 'flex', alignItems: 'center', gap: '20px', padding: '10px 0' }}>
                  <ResponsiveContainer width={160} height={160}>
                    <PieChart>
                      <Pie data={statusData} dataKey="value" cx="50%" cy="50%" outerRadius={64} innerRadius={36} paddingAngle={3}>
                        {statusData.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                      </Pie>
                      <Tooltip contentStyle={tip} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {statusData.map((s, i) => (
                      <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: PALETTE[i % PALETTE.length], flexShrink: 0 }} />
                        <span style={{ flex: 1, fontSize: '12px', color: 'var(--text)', textTransform: 'capitalize' }}>{s.name}</span>
                        <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '14px', fontWeight: 600, color: PALETTE[i % PALETTE.length] }}>{s.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
            }
          </ChartCard>
        </div>

        {/* ── Per-rake dwell vs idle chart ── */}
        {tatDwells.length > 0 && (
          <ChartCard title="Dwell vs Idle per Rake" sub="Current dwell (amber) and idle time (violet) in minutes">
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={tatDwells} margin={{ top: 4, right: 4, bottom: 4, left: -18 }}>
                <XAxis dataKey="name" tick={{ ...axTick, fontFamily: 'IBM Plex Mono' }} axisLine={false} tickLine={false} />
                <YAxis tick={axTick} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v: unknown, n: unknown) => [`${v}m`, n === 'dwell' ? 'Dwell' : 'Idle']} contentStyle={tip} cursor={{ fill: 'var(--accent-bg)' }} />
                <Bar dataKey="dwell" fill="var(--accent)" fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={20} />
                <Bar dataKey="idle"  fill="var(--violet)" fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        )}
      </div>
    </div>
  );
}

function ChartCard({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="card" style={{ padding: '16px 18px' }}>
      <div style={{ marginBottom: '10px' }}>
        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>{title}</div>
        <div className="label" style={{ marginTop: '2px' }}>{sub}</div>
      </div>
      {children}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-2)', padding: '20px 0', textAlign: 'center' }}>{text}</p>;
}
