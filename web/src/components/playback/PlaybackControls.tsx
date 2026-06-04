import type { PlaybackEngine } from '../../hooks/usePlayback';

interface Props {
  rakeIds:        string[];
  startStr:       string;
  endStr:         string;
  selectedRake:   string;
  engine:         PlaybackEngine;
  loading:        boolean;
  totalPositions: number;
  onStartChange:  (v: string) => void;
  onEndChange:    (v: string) => void;
  onRakeChange:   (v: string) => void;
  onLoad:         () => void;
}

const INPUT_CLS = 'bg-gray-700 text-gray-100 text-xs rounded px-2 py-1 border border-gray-600 ' +
                  'focus:outline-none focus:border-blue-500 transition-colors';

function fmtEpoch(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtDuration(startMs: number, endMs: number): string {
  if (!startMs || !endMs) return '';
  const s = Math.round((endMs - startMs) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export default function PlaybackControls({
  rakeIds, startStr, endStr, selectedRake,
  engine, loading, totalPositions,
  onStartChange, onEndChange, onRakeChange, onLoad,
}: Props) {
  const hasData = totalPositions > 0;

  return (
    <div className="bg-gray-800 border-b border-gray-700 px-4 py-2 shrink-0 space-y-2">
      {/* Row 1: Range picker */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-400 whitespace-nowrap">From</label>
          <input
            type="datetime-local"
            value={startStr}
            onChange={e => onStartChange(e.target.value)}
            className={INPUT_CLS}
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-400 whitespace-nowrap">To</label>
          <input
            type="datetime-local"
            value={endStr}
            onChange={e => onEndChange(e.target.value)}
            className={INPUT_CLS}
          />
        </div>
        <select
          value={selectedRake}
          onChange={e => onRakeChange(e.target.value)}
          className={INPUT_CLS}
        >
          <option value="">All Rakes</option>
          {rakeIds.map(id => <option key={id} value={id}>{id}</option>)}
        </select>
        <button
          onClick={onLoad}
          disabled={loading || !startStr || !endStr}
          className="px-3 py-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs rounded transition-colors"
        >
          {loading ? 'Loading…' : '↓ Load'}
        </button>
        {hasData && (
          <span className="text-xs text-gray-500">
            {totalPositions.toLocaleString()} pings · {fmtDuration(engine.startTime, engine.endTime)}
          </span>
        )}
      </div>

      {/* Row 2: Transport (only when data loaded) */}
      {hasData ? (
        <div className="flex items-center gap-3">
          {/* Play / Pause */}
          <button
            onClick={engine.playing ? engine.pause : engine.play}
            className="w-8 h-8 flex items-center justify-center bg-gray-700 hover:bg-gray-600 rounded text-sm text-white transition-colors shrink-0"
            title={engine.playing ? 'Pause' : 'Play'}
          >
            {engine.playing ? '⏸' : '▶'}
          </button>

          {/* Speed buttons */}
          <div className="flex gap-1 shrink-0">
            {([1, 2, 5] as const).map(s => (
              <button
                key={s}
                onClick={() => engine.setSpeed(s)}
                className={`px-2 py-0.5 text-xs rounded transition-colors ${
                  engine.speed === s
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-700 text-gray-400 hover:text-white'
                }`}
              >
                {s}×
              </button>
            ))}
          </div>

          {/* Scrubber */}
          <input
            type="range"
            min={0}
            max={10_000}
            value={Math.round(engine.progress * 10_000)}
            onChange={e => engine.seek(Number(e.target.value) / 10_000)}
            className="flex-1 accent-blue-500 cursor-pointer"
            style={{ height: '4px' }}
          />

          {/* Current time + end time */}
          <span className="text-xs text-gray-300 whitespace-nowrap tabular-nums font-mono shrink-0">
            {fmtEpoch(engine.currentTime)}
            <span className="text-gray-600"> / {fmtEpoch(engine.endTime)}</span>
          </span>
        </div>
      ) : (
        !loading && (
          <p className="text-xs text-gray-500 italic">
            Pick a time range and click Load — rake movements will replay on the map.
          </p>
        )
      )}
    </div>
  );
}
