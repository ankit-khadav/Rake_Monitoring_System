import { useMemo } from 'react';
import type { KPIs, Rake } from '../../types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function fmtTime(secs: number | string | null | undefined): string {
  const s = Number(secs ?? 0);
  if (!s || isNaN(s) || s <= 0) return '—';
  if (s < 60) return `${Math.round(s)}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

const STATUS_COLOR: Record<string, { bg: string; text: string; dot: string }> = {
  inbound:    { bg: 'bg-blue-900/40',   text: 'text-blue-300',   dot: 'bg-blue-400'   },
  loading:    { bg: 'bg-amber-900/40',  text: 'text-amber-300',  dot: 'bg-amber-400'  },
  unloading:  { bg: 'bg-violet-900/40', text: 'text-violet-300', dot: 'bg-violet-400' },
  dispatched: { bg: 'bg-green-900/40',  text: 'text-green-300',  dot: 'bg-green-400'  },
};

// ---------------------------------------------------------------------------
interface Props { kpis: KPIs | null; rakes: Rake[] }

export default function LivePage({ kpis, rakes }: Props) {
  const tatDiff  = kpis ? Number(kpis.avgTatSeconds) - Number(kpis.baselineTatSeconds) : 0;
  const tatPct   = kpis && Number(kpis.baselineTatSeconds) > 0
    ? Math.round(Math.abs(tatDiff) / Number(kpis.baselineTatSeconds) * 100) : 0;
  const tatColor = tatDiff > 60 ? 'text-red-400' : tatDiff < -60 ? 'text-green-400' : 'text-gray-300';
  const tatIcon  = tatDiff > 60 ? '↑' : tatDiff < -60 ? '↓' : '→';

  const activeRakes  = rakes.filter(r => !r.stale);
  const staleRakes   = rakes.filter(r => r.stale);
  const delayedRakes = rakes.filter(r => r.is_delayed);

  return (
    <div className="flex flex-col gap-4 p-4 overflow-y-auto">
      {/* Page title */}
      <div>
        <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Live Overview</h2>
        <p className="text-xs text-gray-500 mt-0.5">Real-time metrics from {rakes.length} tracked rakes</p>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3">
        <KpiCard icon="🚂" label="Active Rakes"    value={String(kpis?.activeRakes ?? '—')} accent="text-blue-400" />
        <KpiCard icon="⚠"  label="Delayed"         value={String(kpis?.delayedCount ?? '—')}
          accent={kpis && Number(kpis.delayedCount) > 0 ? 'text-red-400' : 'text-green-400'} />
        <div className="bg-gray-700/50 rounded-xl p-3 border border-gray-600/30">
          <div className="text-xs text-gray-400 mb-1">⏱ Avg TAT (today)</div>
          <div className={`text-2xl font-bold ${tatColor}`}>{fmtTime(kpis?.avgTatSeconds)}</div>
          {kpis && <div className={`text-xs mt-0.5 ${tatColor}`}>
            {tatIcon}{tatPct}% vs baseline ({fmtTime(kpis.baselineTatSeconds)} avg)
          </div>}
        </div>
        <KpiCard icon="⏸" label="Total Idle (today)" value={fmtTime(kpis?.totalIdleSeconds)} accent="text-violet-400" />
      </div>

      {/* Summary pills */}
      <div className="flex gap-2 flex-wrap">
        <Pill label="Total"   value={rakes.length}        color="gray" />
        <Pill label="Active"  value={activeRakes.length}  color="green" />
        <Pill label="Stale"   value={staleRakes.length}   color="red" />
        <Pill label="Delayed" value={delayedRakes.length} color="yellow" />
      </div>

      {/* Rake status cards */}
      <div>
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Rake Status</h3>
        <div className="flex flex-col gap-2">
          {rakes.map(r => {
            const sc = STATUS_COLOR[r.status] ?? STATUS_COLOR.inbound;
            return (
              <div key={r.rakeId}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 border border-gray-600/20 ${sc.bg} ${r.stale ? 'opacity-50' : ''}`}>
                {/* Status dot */}
                <span className={`w-2 h-2 rounded-full shrink-0 ${sc.dot}${r.stale ? '' : ' animate-pulse'}`} />

                {/* Rake info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-white">{r.rakeId}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${sc.bg} ${sc.text}`}>{r.status}</span>
                    {r.is_delayed ? <span className="text-xs text-red-400">⚠ delayed</span> : null}
                    {r.stale      ? <span className="text-xs text-gray-400">📡 stale</span>  : null}
                  </div>
                  <div className="text-xs text-gray-400 truncate mt-0.5">
                    {r.material} · {r.source}
                    {r.zoneId ? ` · ${r.zoneId}` : ' · transit'}
                  </div>
                </div>

                {/* Metrics */}
                <div className="text-right shrink-0">
                  <div className="text-xs text-amber-300 font-mono">
                    {r.dwellSeconds > 0 ? fmtTime(r.dwellSeconds) : '—'}
                  </div>
                  <div className="text-xs text-gray-500">
                    {r.speed != null ? `${Number(r.speed).toFixed(0)} km/h` : '—'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, label, value, accent }: { icon: string; label: string; value: string; accent: string }) {
  return (
    <div className="bg-gray-700/50 rounded-xl p-3 border border-gray-600/30">
      <div className="text-xs text-gray-400 mb-1">{icon} {label}</div>
      <div className={`text-2xl font-bold ${accent}`}>{value}</div>
    </div>
  );
}

function Pill({ label, value, color }: { label: string; value: number; color: string }) {
  const cls: Record<string, string> = {
    gray:   'bg-gray-700 text-gray-300',
    green:  'bg-green-900/50 text-green-300',
    red:    'bg-red-900/50 text-red-300',
    yellow: 'bg-yellow-900/50 text-yellow-300',
  };
  return (
    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${cls[color] ?? cls.gray}`}>
      {label}: {value}
    </span>
  );
}
