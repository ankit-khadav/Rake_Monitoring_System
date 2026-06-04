import { useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, LineChart, Line, PieChart, Pie, Legend,
} from 'recharts';
import type { KPIs, TatBucket, IdleByZone, Rake } from '../../types';

const PALETTE = ['#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444', '#06b6d4'];
const TIP = { background: '#1f2937', border: '1px solid #374151', color: '#f3f4f6', fontSize: 11 };

function fmtTime(secs: number | null | undefined): string {
  const s = Number(secs ?? 0);
  if (!s || isNaN(s) || s <= 0) return '—';
  if (s < 60) return `${Math.round(s)}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

interface Props {
  tatDist:    TatBucket[];
  idleByZone: IdleByZone[];
  kpis:       KPIs | null;
  rakes:      Rake[];
}

export default function AnalyticsPage({ tatDist, idleByZone, kpis, rakes }: Props) {

  // Zone occupancy — how many rakes are in each zone right now
  const zoneOccupancy = useMemo(() => {
    const map: Record<string, number> = {};
    rakes.forEach(r => { if (r.zoneId) map[r.zoneId] = (map[r.zoneId] ?? 0) + 1; });
    return Object.entries(map).map(([name, count]) => ({ name, count }));
  }, [rakes]);

  // Status breakdown pie data
  const statusBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    rakes.forEach(r => { map[r.status] = (map[r.status] ?? 0) + 1; });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [rakes]);

  // Idle data in minutes for display
  const idleData = idleByZone.map(z => ({
    zoneId: z.zoneId,
    idleMin: Math.round(Number(z.idleSeconds) / 60),
  }));

  return (
    <div className="flex flex-col gap-5 p-4 overflow-y-auto">
      {/* Header */}
      <div>
        <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Analytics & Performance</h2>
        <p className="text-xs text-gray-500 mt-0.5">TAT metrics, zone efficiency, and fleet breakdown</p>
      </div>

      {/* Summary stat cards */}
      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Avg TAT Today"  value={fmtTime(kpis?.avgTatSeconds)}      accent="text-amber-400" />
        <StatCard label="TAT Baseline"   value={fmtTime(kpis?.baselineTatSeconds)} accent="text-gray-300" />
        <StatCard label="Total Idle"     value={fmtTime(kpis?.totalIdleSeconds)}   accent="text-violet-400" />
      </div>

      {/* TAT Distribution */}
      <ChartCard title="TAT Distribution" subtitle="Completed turnaround events by duration bucket">
        {tatDist.length === 0 || tatDist.every(b => b.count === 0) ? (
          <EmptyChart msg="No completed TAT events yet — wait for rakes to exit zones" />
        ) : (
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={tatDist} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
              <XAxis dataKey="bucket" tick={{ fill: '#9ca3af', fontSize: 10 }} />
              <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} allowDecimals={false} />
              <Tooltip contentStyle={TIP} />
              <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                {tatDist.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {/* Idle by Zone */}
      <ChartCard title="Idle Time by Zone" subtitle="Total minutes rakes spent idle in each zone">
        {idleData.length === 0 ? (
          <EmptyChart msg="No idle data yet" />
        ) : (
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={idleData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
              <XAxis dataKey="zoneId" tick={{ fill: '#9ca3af', fontSize: 10 }} />
              <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} />
              <Tooltip formatter={(v: unknown) => [`${String(v)}m`, 'Idle']} contentStyle={TIP} />
              <Bar dataKey="idleMin" radius={[4, 4, 0, 0]}>
                {idleData.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {/* Zone Occupancy */}
      <ChartCard title="Live Zone Occupancy" subtitle="Number of rakes currently inside each zone">
        {zoneOccupancy.length === 0 ? (
          <EmptyChart msg="No rakes currently in any zone" />
        ) : (
          <ResponsiveContainer width="100%" height={130}>
            <BarChart data={zoneOccupancy} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
              <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 10 }} />
              <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} allowDecimals={false} />
              <Tooltip contentStyle={TIP} />
              <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {/* Fleet Status Breakdown */}
      <ChartCard title="Fleet Status Breakdown" subtitle="Distribution of rakes by current operational status">
        {statusBreakdown.length === 0 ? (
          <EmptyChart msg="No rakes loaded" />
        ) : (
          <div className="flex items-center gap-4">
            <ResponsiveContainer width="50%" height={140}>
              <PieChart>
                <Pie data={statusBreakdown} dataKey="value" nameKey="name"
                  cx="50%" cy="50%" outerRadius={55} paddingAngle={3}>
                  {statusBreakdown.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                </Pie>
                <Tooltip contentStyle={TIP} />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-col gap-1.5">
              {statusBreakdown.map((s, i) => (
                <div key={s.name} className="flex items-center gap-2 text-xs">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: PALETTE[i % PALETTE.length] }} />
                  <span className="capitalize text-gray-300">{s.name}</span>
                  <span className="font-bold text-white ml-auto pl-4">{s.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </ChartCard>

      {/* Per-rake dwell breakdown table */}
      <ChartCard title="Per-Rake Dwell & Idle" subtitle="Current dwell and accumulated idle time per rake">
        <table className="w-full text-xs border-collapse mt-1">
          <thead>
            <tr className="text-gray-500 text-left">
              <th className="pb-1.5 pr-3">Rake</th>
              <th className="pb-1.5 pr-3">Zone</th>
              <th className="pb-1.5 pr-3">Dwell</th>
              <th className="pb-1.5">Idle</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700/40">
            {rakes.map(r => (
              <tr key={r.rakeId} className="text-gray-300">
                <td className="py-1.5 pr-3 font-mono font-bold text-white">{r.rakeId}</td>
                <td className="py-1.5 pr-3 truncate max-w-[90px]">{r.zoneId ?? <span className="text-gray-500">—</span>}</td>
                <td className={`py-1.5 pr-3 tabular-nums ${Number(r.dwellSeconds) > 0 ? 'text-amber-300' : 'text-gray-500'}`}>
                  {Number(r.dwellSeconds) > 0 ? `${Math.floor(Number(r.dwellSeconds)/60)}m` : '—'}
                </td>
                <td className={`py-1.5 tabular-nums ${Number(r.idleSeconds) > 0 ? 'text-violet-300' : 'text-gray-500'}`}>
                  {Number(r.idleSeconds) > 0 ? `${Math.floor(Number(r.idleSeconds)/60)}m` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ChartCard>
    </div>
  );
}

// ---------------------------------------------------------------------------
function StatCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="bg-gray-700/40 rounded-xl p-3 border border-gray-600/20 text-center">
      <div className="text-[10px] text-gray-400 mb-1 uppercase tracking-wide">{label}</div>
      <div className={`text-lg font-bold ${accent}`}>{value}</div>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-gray-700/30 rounded-xl border border-gray-600/20 p-4">
      <div className="mb-3">
        <div className="text-xs font-semibold text-gray-200">{title}</div>
        <div className="text-[10px] text-gray-500 mt-0.5">{subtitle}</div>
      </div>
      {children}
    </div>
  );
}

function EmptyChart({ msg }: { msg: string }) {
  return <div className="text-xs text-gray-500 text-center py-4">{msg}</div>;
}
