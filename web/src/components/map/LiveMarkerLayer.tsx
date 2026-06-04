import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Rake } from '../../types';

const SLIDE_DURATION_MS = 2700;

// Custom smooth marker glide using requestAnimationFrame.
// Replaces leaflet.marker.slideto which requires global L (ESM-incompatible).
function animateMarkerTo(marker: L.Marker, target: L.LatLngExpression, ms: number): void {
  const start   = marker.getLatLng();
  const end     = L.latLng(target);
  const began   = performance.now();
  function step() {
    const t = Math.min((performance.now() - began) / ms, 1);
    marker.setLatLng([start.lat + (end.lat - start.lat) * t, start.lng + (end.lng - start.lng) * t]);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// --------------------------------------------------------------------------
// Status → fill colour
// --------------------------------------------------------------------------
const STATUS_COLOR: Record<Rake['status'], string> = {
  inbound:    '#3b82f6',
  loading:    '#f59e0b',
  unloading:  '#8b5cf6',
  dispatched: '#10b981',
};

// 8-direction heading arrow (0 = north, 45 = NE, 90 = east …)
function headingArrow(h: number | undefined): string {
  if (h == null) return '';
  const dirs = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  return dirs[Math.round(h / 45) % 8];
}

// --------------------------------------------------------------------------
// Custom DivIcon — coloured circle + direction arrow + rakeId label
// --------------------------------------------------------------------------
function makeIcon(rake: Rake): L.DivIcon {
  const isStale    = Boolean(rake.stale);
  const isDelayed  = Boolean(rake.is_delayed);
  const inZone     = Boolean(rake.zoneId);
  const color      = isStale ? '#6b7280' : (STATUS_COLOR[rake.status] ?? '#3b82f6');
  const border     = isDelayed ? '#ef4444' : (isStale ? '#9ca3af' : '#ffffff');
  const borderW    = isDelayed ? '3px' : '2.5px';
  const arrow      = headingArrow(rake.heading ?? undefined);

  return L.divIcon({
    className:   '',
    iconSize:    [38, 54],
    iconAnchor:  [19, 19],
    popupAnchor: [0, -24],
    html: `
      <div style="position:relative;text-align:center;width:38px">
        <!-- Direction arrow above circle -->
        ${arrow ? `<div style="
          font-size:11px;line-height:1;
          color:${color};
          text-shadow:0 0 3px rgba(0,0,0,0.8);
          margin-bottom:1px;
        ">${arrow}</div>` : '<div style="height:13px"></div>'}

        <!-- Circle (pulses if in zone and not stale) -->
        <div class="${isStale ? 'rake-marker-stale' : (inZone ? 'rake-in-zone' : '')}" style="
          width:32px;height:32px;
          background:${color};
          border:${borderW} solid ${border};
          border-radius:50%;
          display:flex;align-items:center;justify-content:center;
          box-shadow:0 2px 10px rgba(0,0,0,0.6)${isDelayed ? ',0 0 8px rgba(239,68,68,0.6)' : ''};
          font-size:16px;
          margin:0 auto;
        ">🚂</div>

        <!-- Label: rakeId + speed -->
        <div style="
          margin-top:2px;
          background:${isDelayed ? 'rgba(127,29,29,0.9)' : 'rgba(0,0,0,0.75)'};
          color:${isDelayed ? '#fca5a5' : '#fff'};
          font-size:9px;font-family:monospace;
          padding:1px 4px;border-radius:2px;
          white-space:nowrap;display:inline-block;
        ">${rake.rakeId}${rake.speed != null ? ` ${Number(rake.speed).toFixed(0)}km/h` : ''}</div>
      </div>
    `,
  });
}

// --------------------------------------------------------------------------
// Popup HTML — rich info card
// --------------------------------------------------------------------------
function fmtDwell(secs: number): string {
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  return `${m}m ${secs % 60}s`;
}

function makePopupHtml(r: Rake): string {
  const eta = r.eta
    ? new Date(r.eta).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })
    : '—';

  const rows: [string, string][] = [
    ['Material', r.material],
    ['Source',   r.source],
    ['ETA',      eta],
    ['Zone',     r.zoneId ?? 'transit'],
    ['Dwell',    fmtDwell(r.dwellSeconds)],
    ['Idle',     fmtDwell(r.idleSeconds)],
    ['Status',   r.status],
    ['Priority', String(r.priority)],
  ];

  const tableRows = rows
    .map(([k, v]) => `
      <tr>
        <td style="color:#6b7280;padding:2px 10px 2px 0;font-size:11px;white-space:nowrap">${k}</td>
        <td style="font-size:11px;font-weight:500;color:#111">${v}</td>
      </tr>`)
    .join('');

  const flags = [
    r.is_delayed ? '<span style="color:#d97706">⚠ Delayed</span>' : '',
    r.stale   ? '<span style="color:#ef4444">📡 Stale GPS</span>' : '',
  ].filter(Boolean).join(' · ');

  return `
    <div style="min-width:195px;font-family:-apple-system,BlinkMacSystemFont,sans-serif">
      <div style="font-weight:700;font-size:13px;margin-bottom:6px;color:#111;border-bottom:1px solid #e5e7eb;padding-bottom:4px">
        ${r.rakeId}
      </div>
      <table style="border-collapse:collapse">${tableRows}</table>
      ${flags ? `<div style="margin-top:5px;font-size:11px">${flags}</div>` : ''}
    </div>
  `;
}

// --------------------------------------------------------------------------
// Component — manages raw Leaflet markers imperatively inside MapContainer
// --------------------------------------------------------------------------
interface Props { rakes: Rake[] }

export default function LiveMarkerLayer({ rakes }: Props) {
  const map     = useMap();
  const markerMap = useRef(new Map<string, L.Marker>());

  // Update / create markers on every rakes change
  useEffect(() => {
    const markers = markerMap.current;

    for (const rake of rakes) {
      if (rake.lat == null || rake.lng == null) continue;

      const latlng: L.LatLngExpression = [rake.lat, rake.lng];

      if (markers.has(rake.rakeId)) {
        const m = markers.get(rake.rakeId)!;
        // Smooth glide — requestAnimationFrame interpolation
        animateMarkerTo(m, latlng, SLIDE_DURATION_MS);
        m.setIcon(makeIcon(rake));
        m.setPopupContent(makePopupHtml(rake));
      } else {
        const m = L.marker(latlng, { icon: makeIcon(rake) })
          .bindPopup(makePopupHtml(rake), { maxWidth: 240 })
          .addTo(map);
        markers.set(rake.rakeId, m);
      }
    }
  }, [rakes, map]);

  // Cleanup on unmount (map ref is stable so this runs exactly once)
  useEffect(() => {
    const markers = markerMap.current;
    return () => {
      markers.forEach(m => m.remove());
      markers.clear();
    };
  }, [map]);

  return null;
}
