import { Polygon, Tooltip } from 'react-leaflet';
import type { ZoneFeatureCollection } from '../../types';

// Distinct colour per zone — matches the status colour theme loosely
const ZONE_PALETTE: Record<string, string> = {
  'LOADING-YARD-1': '#f59e0b',
  'SIDING-A':       '#3b82f6',
  'DISPATCH-YARD':  '#10b981',
};

function zoneColor(name: string): string {
  return ZONE_PALETTE[name] ?? '#9ca3af';
}

interface Props {
  zones: ZoneFeatureCollection | null;
}

export default function ZoneLayer({ zones }: Props) {
  if (!zones) return null;

  return (
    <>
      {zones.features.map(f => {
        // GeoJSON [lng, lat] → Leaflet [lat, lng]
        const positions = f.geometry.coordinates[0].map(
          ([lng, lat]) => [lat, lng] as [number, number]
        );
        const color = zoneColor(f.properties.zoneId);
        return (
          <Polygon
            key={f.properties.zoneId}
            positions={positions}
            pathOptions={{
              color,
              fillColor: color,
              fillOpacity: 0.15,
              weight: 2,
              dashArray: '6 4',
            }}
          >
            <Tooltip permanent direction="center">
              <span style={{ fontSize: 11, fontWeight: 600, color }}>{f.properties.zoneId}</span>
            </Tooltip>
          </Polygon>
        );
      })}
    </>
  );
}
