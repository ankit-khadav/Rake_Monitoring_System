import { MapContainer, TileLayer } from 'react-leaflet';
import ZoneLayer from './map/ZoneLayer';
import BoundsController from './map/BoundsController';
import LiveMarkerLayer from './map/LiveMarkerLayer';
import type { Rake, ZoneFeatureCollection } from '../types';

interface Props {
  zones: ZoneFeatureCollection | null;
  rakes: Rake[];
}

export default function MapView({ zones, rakes }: Props) {
  return (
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

      {/* Auto-fit to zone bounds on first zone load */}
      <BoundsController zones={zones} />

      {/* Zone polygons with labels */}
      <ZoneLayer zones={zones} />

      {/* Imperatively managed markers with slideTo animation */}
      <LiveMarkerLayer rakes={rakes} />
    </MapContainer>
  );
}
