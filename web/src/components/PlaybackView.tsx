import { useState, useMemo } from 'react';
import { MapContainer, TileLayer } from 'react-leaflet';
import ZoneLayer from './map/ZoneLayer';
import BoundsController from './map/BoundsController';
import PlaybackControls from './playback/PlaybackControls';
import PlaybackMarkerLayer from './playback/PlaybackMarkerLayer';
import PlaybackTrailLayer from './playback/PlaybackTrailLayer';
import { usePlayback } from '../hooks/usePlayback';
import { fetchPositions } from '../api';
import type { Rake, ZoneFeatureCollection, Position } from '../types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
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
  // Ensure ascending time order per rake
  map.forEach(arr => arr.sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  ));
  return map;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
interface Props {
  zones: ZoneFeatureCollection | null;
  rakes: Rake[];
}

export default function PlaybackView({ zones, rakes }: Props) {
  // Default: last 1 hour
  const [startStr,     setStartStr]     = useState(() => toDatetimeLocal(new Date(Date.now() - 3_600_000)));
  const [endStr,       setEndStr]       = useState(() => toDatetimeLocal(new Date()));
  const [selectedRake, setSelectedRake] = useState('');
  const [rawPositions, setRawPositions] = useState<Position[]>([]);
  const [loading,      setLoading]      = useState(false);

  // Group by rake and sort — recalculated only when raw positions change
  const positionsMap = useMemo(() => groupByRake(rawPositions), [rawPositions]);

  // Playback engine — drives the animation clock
  const engine = usePlayback(positionsMap);

  // ---------------------------------------------------------------------------
  // Load positions from API
  // ---------------------------------------------------------------------------
  async function handleLoad() {
    if (!startStr || !endStr) return;
    engine.pause();
    setLoading(true);

    try {
      const start = new Date(startStr).toISOString();
      const end   = new Date(endStr).toISOString();
      const ids   = selectedRake
        ? [selectedRake]
        : rakes.map(r => r.rakeId);

      if (ids.length === 0) return; // API may not be seeded yet

      // Fetch all rakes in parallel
      const arrays = await Promise.all(
        ids.map(id => fetchPositions(id, start, end).catch(() => [] as Position[]))
      );
      setRawPositions(arrays.flat());
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      <PlaybackControls
        rakeIds={rakes.map(r => r.rakeId)}
        startStr={startStr}
        endStr={endStr}
        selectedRake={selectedRake}
        engine={engine}
        loading={loading}
        totalPositions={rawPositions.length}
        onStartChange={setStartStr}
        onEndChange={setEndStr}
        onRakeChange={setSelectedRake}
        onLoad={handleLoad}
      />

      <div className="flex-1 relative min-h-0">
        <MapContainer
          center={[21.145, 79.095]}
          zoom={14}
          style={{ height: '100%', width: '100%' }}
          className="z-0"
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />

          {/* Reuse zone layer from the live map */}
          <BoundsController zones={zones} />
          <ZoneLayer zones={zones} />

          {/* Animated layers — only rendered when positions are loaded */}
          {rawPositions.length > 0 && (
            <>
              <PlaybackTrailLayer
                positionsMap={positionsMap}
                currentTime={engine.currentTime}
              />
              <PlaybackMarkerLayer
                positionsMap={positionsMap}
                currentTime={engine.currentTime}
              />
            </>
          )}
        </MapContainer>

        {/* Empty-state overlay */}
        {rawPositions.length === 0 && !loading && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
            <div className="bg-gray-900/80 px-6 py-4 rounded-xl text-center">
              <div className="text-2xl mb-2">⏮</div>
              <p className="text-gray-300 text-sm font-medium">No positions loaded</p>
              <p className="text-gray-500 text-xs mt-1">Select a time range above and click Load</p>
            </div>
          </div>
        )}

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
            <div className="bg-gray-900/80 px-6 py-4 rounded-xl text-center">
              <div className="text-gray-300 text-sm animate-pulse">Loading positions…</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
