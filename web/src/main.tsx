import React from 'react';
import ReactDOM from 'react-dom/client';
import L from 'leaflet';

// Leaflet CSS — must come before any React-Leaflet components mount
import 'leaflet/dist/leaflet.css';
import './index.css';

// Fix broken default marker icons in Vite builds (Leaflet uses require() internally)
import markerIconUrl       from 'leaflet/dist/images/marker-icon.png';
import markerIconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadowUrl     from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)['_getIconUrl'];
L.Icon.Default.mergeOptions({
  iconUrl:       markerIconUrl,
  iconRetinaUrl: markerIconRetinaUrl,
  shadowUrl:     markerShadowUrl,
});

import App from './App';
import ErrorBoundary from './ErrorBoundary';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
