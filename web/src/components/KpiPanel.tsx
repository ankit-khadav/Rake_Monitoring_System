import type { KPIs } from '../types';

interface Props { kpis: KPIs | null }

function fmtTime(secs: number): string {
  if (secs === 0) return '—';
  if (secs < 60) return `${Math.round(secs)}s`;
  const m = Math.floor(secs / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function pctDiff(a: number, b: number): string {
  if (b === 0) return '';
  return `${Math.abs(Math.round(((a - b) / b) * 100))}%`;
}

export default function KpiPanel({ kpis }: Props) {
  // TAT comparison
  const tatDiff    = kpis ? kpis.avgTatSeconds - kpis.baselineTatSeconds : 0;
  const tatColor   = tatDiff > 120 ? 'text-red-400' : tatDiff < -120 ? 'text-green-400' : 'text-gray-300';
  const tatArrow   = tatDiff > 120 ? '↑' : tatDiff < -120 ? '↓' : '→';
  const tatBadge   = kpis && kpis.baselineTatSeconds > 0
    ? `${tatArrow}${pctDiff(kpis.avgTatSeconds, kpis.baselineTatSeconds)} vs baseline`
    : 'vs baseline n/a';

  return (
    <div className="p-3 border-b border-gray-700 shrink-0 space-y-2">
      {/* Row 1: Active + Delayed */}
      <div className="grid grid-cols-2 gap-2">
        <Tile
          icon="🚂"
          label="Active Rakes"
          value={kpis?.activeRakes ?? '—'}
          accent="text-blue-400"
        />
        <Tile
          icon="⚠"
          label="Delayed"
          value={kpis?.delayedCount ?? '—'}
          accent={kpis && kpis.delayedCount > 0 ? 'text-red-400' : 'text-green-400'}
        />
      </div>

      {/* Avg TAT with baseline comparison */}
      <div className="bg-gray-700/60 rounded-lg p-3">
        <div className="text-xs text-gray-400 mb-1">⏱ Avg TAT (today)</div>
        <div className={`text-xl font-bold ${tatColor}`}>
          {kpis ? fmtTime(kpis.avgTatSeconds) : '—'}
        </div>
        {kpis && (
          <div className={`text-xs mt-0.5 ${tatColor}`}>
            {tatBadge}
            {kpis.baselineTatSeconds > 0 && (
              <span className="text-gray-500 ml-1">({fmtTime(kpis.baselineTatSeconds)} avg)</span>
            )}
          </div>
        )}
      </div>

      {/* Total idle */}
      <Tile
        icon="⏸"
        label="Total Idle (today)"
        value={kpis ? fmtTime(kpis.totalIdleSeconds) : '—'}
        accent="text-violet-400"
        fullWidth
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-component: individual KPI tile
// ---------------------------------------------------------------------------
interface TileProps {
  icon: string;
  label: string;
  value: string | number;
  accent: string;
  fullWidth?: boolean;
}

function Tile({ icon, label, value, accent, fullWidth }: TileProps) {
  return (
    <div className={`bg-gray-700/60 rounded-lg p-3 ${fullWidth ? 'col-span-2' : ''}`}>
      <div className="text-xs text-gray-400 mb-1">{icon} {label}</div>
      <div className={`text-xl font-bold ${accent}`}>{String(value)}</div>
    </div>
  );
}
