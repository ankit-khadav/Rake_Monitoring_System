import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Rake } from '../../types';

// Matches the 8-second ping interval so markers glide continuously without stopping
const SLIDE_MS = 7800;

// Direction arrow from bearing
function headingArrow(h: number | undefined): string {
  if (h == null) return '';
  const dirs = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  return dirs[Math.round(h / 45) % 8];
}

// Status → amber-first palette (matches ops terminal)
const STATUS_HEX: Record<string, string> = {
  inbound:    '#3B82F6',
  loading:    '#F59E0B',
  unloading:  '#8B5CF6',
  dispatched: '#10B981',
};

function makeIcon(rake: Rake): L.DivIcon {
  const stale    = Boolean(rake.stale);
  const delayed  = Boolean(rake.is_delayed);
  const inZone   = Boolean(rake.zoneId);
  const color    = stale ? '#334155' : (STATUS_HEX[rake.status] ?? '#3B82F6');
  const ring     = delayed ? '#EF4444' : (stale ? '#334155' : color);
  const arrow    = headingArrow(rake.heading ?? undefined);

  return L.divIcon({
    className:   '',
    iconSize:    [40, 52],
    iconAnchor:  [20, 20],
    popupAnchor: [0, -24],
    html: `
<div style="position:relative;text-align:center;width:40px;font-family:'IBM Plex Sans',sans-serif">
  ${arrow ? `<div style="font-size:11px;line-height:1;color:${color};margin-bottom:2px;font-weight:600">${arrow}</div>`
           : `<div style="height:13px"></div>`}
  <div
    class="${stale ? 'rake-marker-stale' : inZone ? 'rake-in-zone' : ''}"
    style="
      width:30px;height:30px;margin:0 auto;
      background:${color}18;
      border:1.5px solid ${ring};
      border-radius:6px;
      display:flex;align-items:center;justify-content:center;
      font-size:15px;
      box-shadow:0 2px 8px rgba(0,0,0,0.35);
      ${delayed ? `outline:2px solid ${ring};outline-offset:2px;` : ''}
    ">🚂</div>
  <div style="
    margin-top:3px;
    background:rgba(10,12,20,0.82);
    border:1px solid ${color}30;
    border-radius:3px;
    color:${color};
    font-size:9px;
    font-family:'IBM Plex Mono',monospace;
    font-weight:600;
    padding:1px 4px;
    white-space:nowrap;
    display:inline-block;
  ">${rake.rakeId}</div>
</div>
    `,
  });
}

function fmtDwell(s: number): string {
  if (!s) return '—';
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m/60)}h ${m%60}m`;
}

function makePopup(r: Rake): string {
  const eta = r.eta ? new Date(r.eta).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const color = STATUS_HEX[r.status] ?? '#3B82F6';
  const rows = [
    ['Material', r.material],
    ['Source',   r.source],
    ['ETA',      eta],
    ['Zone',     r.zoneId ?? 'Transit'],
    ['Dwell',    fmtDwell(r.dwellSeconds)],
    ['Idle',     fmtDwell(r.idleSeconds)],
    ['Speed',    r.speed != null ? `${Number(r.speed).toFixed(0)} km/h` : '—'],
    ['Priority', String(r.priority)],
    ['Status',   r.status],
  ];
  const trs = rows.map(([k, v]) => `
    <tr>
      <td style="color:#6B7480;padding:2px 12px 2px 0;font-size:10px;font-family:'IBM Plex Sans',sans-serif;font-weight:500">${k}</td>
      <td style="font-size:11px;font-family:'IBM Plex Mono',monospace;color:#C8D0DC">${v}</td>
    </tr>`).join('');
  return `
    <div style="min-width:200px;font-family:'IBM Plex Sans',sans-serif">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #252A3E">
        <span style="font-family:'IBM Plex Mono',monospace;font-size:13px;font-weight:600;color:${color}">${r.rakeId}</span>
        ${r.is_delayed ? `<span style="font-size:10px;color:#C84040;background:#C8404015;padding:1px 7px;border:1px solid #C8404030;border-radius:3px">Delayed</span>` : ''}
        ${r.stale      ? `<span style="font-size:10px;color:#6A7488;padding:1px 7px;border:1px solid #252A3E;border-radius:3px">Stale</span>` : ''}
      </div>
      <table style="border-collapse:collapse">${trs}</table>
    </div>`;
}

interface Props { rakes: Rake[] }

// Per-marker animation state: the running rAF id and the target we are gliding toward.
interface Anim { raf: number | null; tLat: number; tLng: number; }

export default function LiveMarkerLayer({ rakes }: Props) {
  const map       = useMap();
  const markerMap = useRef(new Map<string, L.Marker>());
  const animMap   = useRef(new Map<string, Anim>());

  // Smoothly glide a marker to `target`, cancelling any animation already in flight
  // for that marker so two rAF loops never fight over setLatLng (the cause of the
  // jittery / off-path movement).
  function animateTo(rakeId: string, marker: L.Marker, tLat: number, tLng: number, ms: number) {
    const existing = animMap.current.get(rakeId);
    if (existing?.raf != null) cancelAnimationFrame(existing.raf);

    const start = marker.getLatLng();
    const began = performance.now();
    const anim: Anim = { raf: null, tLat, tLng };
    animMap.current.set(rakeId, anim);

    const step = () => {
      const t = Math.min((performance.now() - began) / ms, 1);
      marker.setLatLng([start.lat + (tLat - start.lat) * t, start.lng + (tLng - start.lng) * t]);
      if (t < 1) {
        anim.raf = requestAnimationFrame(step);
      } else {
        anim.raf = null; // animation finished cleanly
      }
    };
    anim.raf = requestAnimationFrame(step);
  }

  useEffect(() => {
    const markers = markerMap.current;
    for (const rake of rakes) {
      if (rake.lat == null || rake.lng == null) continue;
      const tLat = Number(rake.lat), tLng = Number(rake.lng);

      if (markers.has(rake.rakeId)) {
        const m = markers.get(rake.rakeId)!;
        // Always refresh icon/popup (cheap) so status/dwell stay current…
        m.setIcon(makeIcon(rake));
        m.setPopupContent(makePopup(rake));

        // …but only (re)start the glide when the destination actually changed.
        // This stops the effect from restarting animations for the 5 rakes that
        // did NOT move every time any single rake sends a ping.
        const prev = animMap.current.get(rake.rakeId);
        const moved = !prev || prev.tLat !== tLat || prev.tLng !== tLng;
        if (moved) animateTo(rake.rakeId, m, tLat, tLng, SLIDE_MS);
      } else {
        const m = L.marker([tLat, tLng], { icon: makeIcon(rake) })
          .bindPopup(makePopup(rake), { maxWidth: 260, className: 'ops-popup' })
          .addTo(map);
        markers.set(rake.rakeId, m);
        animMap.current.set(rake.rakeId, { raf: null, tLat, tLng });
      }
    }
  }, [rakes, map]);

  useEffect(() => {
    const markers = markerMap.current;
    const anims   = animMap.current;
    return () => {
      anims.forEach(a => { if (a.raf != null) cancelAnimationFrame(a.raf); });
      anims.clear();
      markers.forEach(m => m.remove());
      markers.clear();
    };
  }, [map]);

  return null;
}
