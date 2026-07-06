import { Polygon, Tooltip } from 'react-leaflet';
import type { ZoneFeatureCollection } from '../../types';

const ZONES: Record<string, { stroke: string; fill: string }> = {
  'LOADING-YARD-1': { stroke: '#F59E0B', fill: 'rgba(245,158,11,0.08)'  },
  'SIDING-A':       { stroke: '#3B82F6', fill: 'rgba(59,130,246,0.08)'  },
  'DISPATCH-YARD':  { stroke: '#10B981', fill: 'rgba(16,185,129,0.08)'  },
};
function zoneStyle(name: string) {
  return ZONES[name] ?? { stroke: '#64748B', fill: 'rgba(100,116,139,0.06)' };
}

interface Props { zones: ZoneFeatureCollection | null }

export default function ZoneLayer({ zones }: Props) {
  if (!zones) return null;
  return (
    <>
      {zones.features.map(f => {
        const positions = f.geometry.coordinates[0].map(
          ([lng, lat]) => [lat, lng] as [number, number]
        );
        const { stroke, fill } = zoneStyle(f.properties.zoneId);
        return (
          <Polygon
            key={f.properties.zoneId}
            positions={positions}
            pathOptions={{
              color: stroke,
              fillColor: fill,
              fillOpacity: 1,
              weight: 1.5,
              dashArray: '6 4',
              opacity: 0.9,
            }}
          >
            <Tooltip permanent direction="center">
              {f.properties.zoneId}
            </Tooltip>
          </Polygon>
        );
      })}
    </>
  );
}
