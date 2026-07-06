import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Position } from '../../types';

// ---------------------------------------------------------------------------
// Linear interpolation between bracketing position records
// ---------------------------------------------------------------------------
function interpolateAt(
  positions: Position[],
  timeMs: number,
): { lat: number; lng: number } | null {
  if (positions.length === 0) return null;

  const idx = positions.findIndex(
    p => new Date(p.timestamp).getTime() > timeMs
  );

  // Before first record
  if (idx === 0) return null;
  // Past last record — freeze at final position
  if (idx === -1) {
    const last = positions[positions.length - 1];
    return { lat: Number(last.lat), lng: Number(last.lng) };
  }

  const prev   = positions[idx - 1];
  const next   = positions[idx];
  const prevMs = new Date(prev.timestamp).getTime();
  const nextMs = new Date(next.timestamp).getTime();
  const t      = nextMs === prevMs ? 0 : (timeMs - prevMs) / (nextMs - prevMs);

  // Force Number() — MySQL DECIMAL cols arrive as strings, causing string concat otherwise
  const pLat = Number(prev.lat), pLng = Number(prev.lng);
  const nLat = Number(next.lat), nLng = Number(next.lng);

  return {
    lat: pLat + (nLat - pLat) * t,
    lng: pLng + (nLng - pLng) * t,
  };
}

// ---------------------------------------------------------------------------
// Deterministic colour from rakeId ("RAKE-02" → index 1)
// ---------------------------------------------------------------------------
const PALETTE = ['#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444'];
function rakeColor(rakeId: string): string {
  const idx = parseInt(rakeId.match(/\d+$/)?.[0] ?? '1', 10) - 1;
  return PALETTE[idx % PALETTE.length];
}

function makeIcon(rakeId: string): L.DivIcon {
  const color = rakeColor(rakeId);
  return L.divIcon({
    className:   '',
    iconSize:    [30, 42],
    iconAnchor:  [15, 15],
    popupAnchor: [0, -18],
    html: `
      <div style="position:relative;text-align:center;width:30px">
        <div style="
          width:26px;height:26px;
          background:${color};border:2px solid #fff;
          border-radius:50%;display:flex;align-items:center;justify-content:center;
          box-shadow:0 2px 6px rgba(0,0,0,0.45);font-size:13px;margin:0 auto;color:#fff;
        ">🚂</div>
        <div style="
          margin-top:1px;background:rgba(0,0,0,0.72);color:#fff;
          font-size:9px;font-family:monospace;padding:1px 3px;
          border-radius:2px;white-space:nowrap;display:inline-block;
        ">${rakeId}</div>
      </div>
    `,
  });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
interface Props {
  positionsMap: Map<string, Position[]>;
  currentTime:  number;
}

export default function PlaybackMarkerLayer({ positionsMap, currentTime }: Props) {
  const map       = useMap();
  const markerMap = useRef(new Map<string, L.Marker>());

  useEffect(() => {
    const markers = markerMap.current;

    // Update / create
    positionsMap.forEach((positions, rakeId) => {
      const pos = interpolateAt(positions, currentTime);
      if (!pos) return;

      const latlng: L.LatLngExpression = [pos.lat, pos.lng];

      if (markers.has(rakeId)) {
        markers.get(rakeId)!.setLatLng(latlng);
      } else {
        const m = L.marker(latlng, { icon: makeIcon(rakeId) })
          .bindTooltip(rakeId, { direction: 'top', offset: [0, -18] })
          .addTo(map);
        markers.set(rakeId, m);
      }
    });

    // Remove markers for rakes removed from positionsMap
    markers.forEach((m, id) => {
      if (!positionsMap.has(id)) { m.remove(); markers.delete(id); }
    });
  }, [positionsMap, currentTime, map]);

  // Cleanup on unmount
  useEffect(() => {
    const markers = markerMap.current;
    return () => { markers.forEach(m => m.remove()); markers.clear(); };
  }, [map]);

  return null;
}
