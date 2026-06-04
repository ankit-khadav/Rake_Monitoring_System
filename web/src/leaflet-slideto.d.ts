import type * as L from 'leaflet';

// Augment Leaflet Marker with slideTo from leaflet.marker.slideto plugin
declare module 'leaflet' {
  interface Marker {
    slideTo(
      latlng: L.LatLngExpression,
      options?: { duration?: number; keepAtCenter?: boolean }
    ): this;
  }
}

declare module 'leaflet.marker.slideto' {
  const _: unknown;
  export default _;
}
