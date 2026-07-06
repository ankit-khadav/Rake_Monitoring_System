import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Position } from '../../types';

const PALETTE = ['#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444'];
function rakeColor(rakeId: string): string {
  const idx = parseInt(rakeId.match(/\d+$/)?.[0] ?? '1', 10) - 1;
  return PALETTE[idx % PALETTE.length];
}

interface Props {
  positionsMap: Map<string, Position[]>;
  currentTime:  number;
}

export default function PlaybackTrailLayer({ positionsMap, currentTime }: Props) {
  const map     = useMap();
  const linesRef = useRef(new Map<string, L.Polyline>());

  useEffect(() => {
    const lines = linesRef.current;

    positionsMap.forEach((positions, rakeId) => {
      // All recorded points up to currentTime
      const trail = positions
        .filter(p => new Date(p.timestamp).getTime() <= currentTime)
        // Force Number() — MySQL DECIMAL arrives as string
        .map(p => [Number(p.lat), Number(p.lng)] as [number, number]);

      if (lines.has(rakeId)) {
        lines.get(rakeId)!.setLatLngs(trail);
      } else {
        const line = L.polyline(trail, {
          color:   rakeColor(rakeId),
          weight:  2,
          opacity: 0.7,
        }).addTo(map);
        lines.set(rakeId, line);
      }
    });

    // Remove stale lines
    lines.forEach((l, id) => {
      if (!positionsMap.has(id)) { l.remove(); lines.delete(id); }
    });
  }, [positionsMap, currentTime, map]);

  useEffect(() => {
    const lines = linesRef.current;
    return () => { lines.forEach(l => l.remove()); lines.clear(); };
  }, [map]);

  return null;
}
