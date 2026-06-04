import { useState, useMemo } from 'react';
import type { Rake } from '../../types';

type StatusFilter = 'all' | Rake['status'];
type SortKey = 'rakeId' | 'priority' | 'dwellSeconds' | 'idleSeconds' | 'status';
type SortDir = 'asc' | 'desc';

const STATUS_PILL: Record<string, string> = {
  inbound:    'bg-blue-900/60   text-blue-300',
  loading:    'bg-amber-900/60  text-amber-300',
  unloading:  'bg-violet-900/60 text-violet-300',
  dispatched: 'bg-green-900/60  text-green-300',
};

function fmtDwell(s: number): string {
  if (!s) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function fmtEta(eta: string | null): string {
  if (!eta) return '—';
  return new Date(eta).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface Props { rakes: Rake[] }

export default function FleetPage({ rakes }: Props) {
  const [query,   setQuery]   = useState('');
  const [filter,  setFilter]  = useState<StatusFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('priority');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const STATUSES: StatusFilter[] = ['all', 'inbound', 'loading', 'unloading', 'dispatched'];

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir(key === 'dwellSeconds' || key === 'idleSeconds' ? 'desc' : 'asc'); }
  }

  const filtered = useMemo(() => {
    let list = rakes;
    if (filter !== 'all') list = list.filter(r => r.status === filter);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(r =>
        r.rakeId.toLowerCase().includes(q) ||
        r.material.toLowerCase().includes(q) ||
        r.source.toLowerCase().includes(q) ||
        (r.zoneId ?? '').toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'rakeId' || sortKey === 'status') {
        cmp = (a[sortKey] as string).localeCompare(b[sortKey] as string);
      } else {
        cmp = Number(a[sortKey]) - Number(b[sortKey]);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rakes, filter, query, sortKey, sortDir]);

  function SortTh({ col, label }: { col: SortKey; label: string }) {
    const active = sortKey === col;
    return (
      <th className="px-3 py-2.5 text-left text-xs font-semibold cursor-pointer select-none hover:text-white whitespace-nowrap"
        onClick={() => toggleSort(col)}>
        {label} <span className="ml-0.5 opacity-60">{active ? (sortDir === 'asc' ? '↑' : '↓') : '⇅'}</span>
      </th>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-gray-700">
        <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Fleet Table</h2>
        <p className="text-xs text-gray-500 mt-0.5">{filtered.length} of {rakes.length} rakes shown</p>
      </div>

      {/* Controls */}
      <div className="px-4 py-3 border-b border-gray-700 space-y-2">
        <input
          type="text" placeholder="Search by Rake ID, material, source, zone…"
          value={query} onChange={e => setQuery(e.target.value)}
          className="w-full bg-gray-700 text-gray-100 text-xs rounded-lg px-3 py-2
                     border border-gray-600 focus:outline-none focus:border-blue-500 placeholder-gray-500"
        />
        <div className="flex gap-1 flex-wrap">
          {STATUSES.map(s => (
            <button key={s} onClick={() => setFilter(s)}
              className={`px-3 py-1 text-xs rounded-full capitalize transition-colors ${
                filter === s
                  ? 'bg-blue-600 text-white'
                  : 'bg-gray-700 text-gray-400 hover:text-white'
              }`}>
              {s === 'all' ? `All (${rakes.length})` : s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-sm border-collapse">
          <thead className="sticky top-0 bg-gray-800 text-gray-400 z-10">
            <tr>
              <SortTh col="rakeId"       label="Rake ID" />
              <th className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">Material</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">Source</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">ETA</th>
              <SortTh col="status"       label="Status" />
              <th className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">Zone</th>
              <SortTh col="dwellSeconds" label="Dwell" />
              <SortTh col="idleSeconds"  label="Idle" />
              <th className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">Speed</th>
              <SortTh col="priority"     label="Pri" />
              <th className="px-3 py-2.5 text-left text-xs font-semibold whitespace-nowrap">Flags</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700/50">
            {filtered.length === 0 ? (
              <tr><td colSpan={11} className="px-4 py-10 text-center text-gray-500 text-sm">No rakes match your filter</td></tr>
            ) : filtered.map(r => (
              <tr key={r.rakeId} className={`hover:bg-gray-700/30 transition-colors ${r.stale ? 'opacity-50' : ''}`}>
                <td className="px-3 py-2 font-mono font-bold text-white text-xs">{r.rakeId}</td>
                <td className="px-3 py-2 text-gray-300 text-xs">{r.material}</td>
                <td className="px-3 py-2 text-gray-300 text-xs">{r.source}</td>
                <td className="px-3 py-2 text-gray-400 text-xs whitespace-nowrap">{fmtEta(r.eta)}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${STATUS_PILL[r.status] ?? ''}`}>{r.status}</span>
                </td>
                <td className="px-3 py-2 text-gray-300 text-xs">{r.zoneId ?? <span className="text-gray-500 italic">transit</span>}</td>
                <td className={`px-3 py-2 tabular-nums font-mono text-xs ${Number(r.dwellSeconds) > 0 ? 'text-amber-300' : 'text-gray-500'}`}>
                  {fmtDwell(Number(r.dwellSeconds))}
                </td>
                <td className={`px-3 py-2 tabular-nums font-mono text-xs ${Number(r.idleSeconds) > 0 ? 'text-violet-300' : 'text-gray-500'}`}>
                  {fmtDwell(Number(r.idleSeconds))}
                </td>
                <td className="px-3 py-2 tabular-nums text-gray-300 text-xs">
                  {r.speed != null ? `${Number(r.speed).toFixed(0)} km/h` : '—'}
                </td>
                <td className="px-3 py-2 text-center text-gray-300 text-xs">{r.priority}</td>
                <td className="px-3 py-2">
                  <div className="flex gap-1">
                    {!!r.is_delayed && <span className="text-[10px] bg-yellow-900/50 text-yellow-300 px-1.5 py-0.5 rounded">delayed</span>}
                    {!!r.stale      && <span className="text-[10px] bg-red-900/50    text-red-300    px-1.5 py-0.5 rounded">stale</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
