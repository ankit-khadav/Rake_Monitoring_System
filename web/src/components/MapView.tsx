import { MapContainer, TileLayer } from 'react-leaflet';
import ZoneLayer from './map/ZoneLayer';
import BoundsController from './map/BoundsController';
import LiveMarkerLayer from './map/LiveMarkerLayer';
import type { Rake, ZoneFeatureCollection } from '../types';
import type { Theme } from './TopBar';

// Dark Matter (dark theme) / Positron (light theme) — both free CartoDB, no API key
const TILES = {
  dark:  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
};

interface Props {
  zones: ZoneFeatureCollection | null;
  rakes: Rake[];
  theme: Theme;
}

export default function MapView({ zones, rakes, theme }: Props) {
  return (
    <MapContainer
      center={[21.145, 79.095]}
      zoom={14}
      style={{ height: '100%', width: '100%' }}
      className="z-0"
      zoomControl={true}
    >
      <TileLayer
        key={theme}   /* key forces re-mount when tile URL changes */
        url={TILES[theme]}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        subdomains="abcd"
        maxZoom={20}
      />
      <BoundsController zones={zones} />
      <ZoneLayer zones={zones} />
      <LiveMarkerLayer rakes={rakes} />
    </MapContainer>
  );
}
