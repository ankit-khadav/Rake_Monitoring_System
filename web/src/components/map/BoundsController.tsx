import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { ZoneFeatureCollection } from '../../types';

interface Props {
  zones: ZoneFeatureCollection | null;
}

export default function BoundsController({ zones }: Props) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (!zones || zones.features.length === 0 || fitted.current) return;

    const bounds = L.latLngBounds([]);
    zones.features.forEach(f => {
      f.geometry.coordinates[0].forEach(([lng, lat]) => bounds.extend([lat, lng]));
    });

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      fitted.current = true;
    }
  }, [zones, map]);

  return null;
}
