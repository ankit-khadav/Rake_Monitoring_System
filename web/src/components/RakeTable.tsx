import { useState, useMemo } from 'react';
import type { Rake } from '../types';

type SortKey = 'priority' | 'dwellSeconds' | 'idleSeconds' | 'rakeId';
type SortDir = 'asc' | 'desc';

const STATUS_PILL: Record<string, string> = {
  inbound:    'bg-blue-900/60   text-blue-300',
  loading:    'bg-amber-900/60  text-amber-300',
  unloading:  'bg-violet-900/60 text-violet-300',
  dispatched: 'bg-green-900/60  text-green-300',
};

function fmtDwell(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function fmtEta(eta: string | null): string {
  if (!eta) return '—';
  return new Date(eta).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface Props { rakes: Rake[] }

export default function RakeTable({ rakes }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('priority');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      // dwell/idle default descending (biggest first), others ascending
      setSortDir(key === 'dwellSeconds' || key === 'idleSeconds' ? 'desc' : 'asc');
    }
  }

  const sorted = useMemo(() => {
    return [...rakes].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'rakeId') {
        cmp = a.rakeId.localeCompare(b.rakeId);
      } else {
        cmp = (a[sortKey] as number) - (b[sortKey] as number);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rakes, sortKey, sortDir]);

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <span className="opacity-25 ml-1">⇅</span>;
    return <span className="ml-1">{sortDir === 'asc' ? '↑' : '↓'}</span>;
  }

  function SortTh({ col, label }: { col: SortKey; label: string }) {
    return (
      <th
        className="px-3 py-2 text-left font-medium whitespace-nowrap cursor-pointer select-none hover:text-white transition-colors"
        onClick={() => toggleSort(col)}
      >
        {label}<SortIcon col={col} />
      </th>
    );
  }

  return (
    <div className="overflow-auto h-full">
      <table className="w-full text-sm border-collapse">
        <thead className="sticky top-0 bg-gray-800 text-gray-400 text-xs z-10">
          <tr>
            <SortTh col="rakeId"       label="Rake ID" />
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Material</th>
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Source</th>
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">ETA</th>
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Status</th>
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Zone</th>
            <SortTh col="dwellSeconds" label="Dwell" />
            <SortTh col="idleSeconds"  label="Idle" />
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Speed</th>
            <SortTh col="priority"     label="Pri" />
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Flags</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-700">
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={11} className="px-3 py-8 text-center text-gray-500">
                No rakes — start the API and simulator
              </td>
            </tr>
          ) : (
            sorted.map(r => (
              <tr
                key={r.rakeId}
                className={`hover:bg-gray-700/40 transition-colors ${r.stale ? 'opacity-50' : ''}`}
              >
                <td className="px-3 py-1.5 font-mono text-white font-medium">{r.rakeId}</td>
                <td className="px-3 py-1.5 text-gray-300">{r.material}</td>
                <td className="px-3 py-1.5 text-gray-300">{r.source}</td>
                <td className="px-3 py-1.5 text-gray-300 tabular-nums text-xs">{fmtEta(r.eta)}</td>
                <td className="px-3 py-1.5">
                  <span className={`px-2 py-0.5 rounded-full text-xs ${STATUS_PILL[r.status] ?? ''}`}>
                    {r.status}
                  </span>
                </td>
                <td className="px-3 py-1.5 text-gray-300">
                  {r.zoneId ?? <span className="text-gray-500 italic">transit</span>}
                </td>
                <td className={`px-3 py-1.5 tabular-nums font-mono ${r.dwellSeconds > 0 ? 'text-amber-300' : ''}`}>
                  {fmtDwell(r.dwellSeconds)}
                </td>
                <td className={`px-3 py-1.5 tabular-nums font-mono ${r.idleSeconds > 0 ? 'text-violet-300' : ''}`}>
                  {fmtDwell(r.idleSeconds)}
                </td>
                <td className="px-3 py-1.5 tabular-nums text-gray-300">
                  {r.speed != null ? `${Number(r.speed).toFixed(0)} km/h` : '—'}
                </td>
                <td className="px-3 py-1.5 text-center text-gray-300">{r.priority}</td>
                <td className="px-3 py-1.5">
                  <div className="flex gap-1 flex-wrap">
                    {!!r.is_delayed && (
                      <span className="px-1.5 py-0.5 text-xs bg-yellow-900/50 text-yellow-300 rounded">delayed</span>
                    )}
                    {!!r.stale && (
                      <span className="px-1.5 py-0.5 text-xs bg-red-900/50 text-red-300 rounded">stale</span>
                    )}
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
