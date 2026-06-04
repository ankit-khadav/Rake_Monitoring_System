import { useState, useEffect, useRef } from 'react';
import TopBar, { type Page } from './components/TopBar';
import MapView from './components/MapView';
import PlaybackView from './components/PlaybackView';
import LivePage from './components/pages/LivePage';
import FleetPage from './components/pages/FleetPage';
import AnalyticsPage from './components/pages/AnalyticsPage';
import AlertsPage from './components/pages/AlertsPage';
import {
  fetchRakes, fetchZones, fetchKpis, fetchAlerts,
  fetchTatDist, fetchIdleByZone,
  socket, onPosition, onStale, onActivity,
} from './api';
import type {
  Rake, ZoneFeatureCollection, KPIs, Alert, AlertItem,
  TatBucket, IdleByZone, PositionEvent, ActivityEvent,
} from './types';

const KPI_POLL_MS       = 15_000;
const CHART_POLL_MS     = 30_000;
const IDLE_ALERT_SECS   = 300;
const IDLE_COOLDOWN_MS  = 120_000;

function toAlertItem(a: Alert, idx: number): AlertItem {
  const mins = Math.round((a.valueSeconds ?? 0) / 60);
  const reason =
    a.type === 'delay' ? `Dwell exceeded zone limit (${mins}m)` :
    a.type === 'idle'  ? `Idle for ${mins}m in zone` :
                         `No GPS signal for ${mins}m`;
  return {
    id: `rest-${idx}-${a.rakeId}-${a.timestamp}`,
    type: a.type, rakeId: a.rakeId, zoneId: a.zoneId,
    timestamp: a.timestamp, valueSeconds: a.valueSeconds, reason, isLive: false,
  };
}

export default function App() {
  const [page,       setPage]       = useState<Page>('live');
  const [rakes,      setRakes]      = useState<Rake[]>([]);
  const [zones,      setZones]      = useState<ZoneFeatureCollection | null>(null);
  const [kpis,       setKpis]       = useState<KPIs | null>(null);
  const [alerts,     setAlerts]     = useState<AlertItem[]>([]);
  const [tatDist,    setTatDist]    = useState<TatBucket[]>([]);
  const [idleByZone, setIdleByZone] = useState<IdleByZone[]>([]);
  const [connected,  setConnected]  = useState(false);
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>([]);

  // Lazy-mount PlaybackView — initialise Leaflet only when first visited
  const [playbackMounted, setPlaybackMounted] = useState(false);
  useEffect(() => { if (page === 'playback') setPlaybackMounted(true); }, [page]);

  const isDelayedRef     = useRef(new Map<string, boolean>());
  const lastIdleAlertRef = useRef(new Map<string, number>());

  // ---------------------------------------------------------------------------
  // Initial load
  // ---------------------------------------------------------------------------
  useEffect(() => {
    void fetchRakes().then(raw => setRakes(raw.map(normaliseRake))).catch(() => {});
    void fetchZones().then(setZones).catch(() => {});
    void fetchKpis().then(setKpis).catch(() => {});
    void fetchAlerts().then(rs => setAlerts(rs.map(toAlertItem))).catch(() => {});
    void fetchTatDist().then(setTatDist).catch(() => {});
    void fetchIdleByZone().then(setIdleByZone).catch(() => {});
  }, []);

  // ---------------------------------------------------------------------------
  // Polling
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const kpiT = setInterval(
      () => void fetchKpis().then(setKpis).catch(() => {}),
      KPI_POLL_MS,
    );
    const chartT = setInterval(() => {
      void fetchTatDist().then(setTatDist).catch(() => {});
      void fetchIdleByZone().then(setIdleByZone).catch(() => {});
    }, CHART_POLL_MS);
    return () => { clearInterval(kpiT); clearInterval(chartT); };
  }, []);

  // ---------------------------------------------------------------------------
  // Socket.io
  // ---------------------------------------------------------------------------
  useEffect(() => {
    socket.connect();
    socket.on('connect',    () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    const offPos = onPosition((ev: PositionEvent) => {
      setRakes(prev => prev.map(r =>
        r.rakeId === ev.rakeId
          ? { ...r,
              lat: ev.lat, lng: ev.lng, speed: ev.speed, heading: ev.heading ?? r.heading,
              zoneId: ev.zoneId, status: ev.status,
              dwellSeconds: ev.dwellSeconds, idleSeconds: ev.idleSeconds,
              is_delayed: ev.delayed ? 1 : 0, stale: 0 }
          : r
      ));

      const wasDelayed = isDelayedRef.current.get(ev.rakeId) ?? false;
      if (ev.delayed && !wasDelayed) {
        isDelayedRef.current.set(ev.rakeId, true);
        setKpis(prev => prev ? { ...prev, delayedCount: prev.delayedCount + 1 } : prev);
        pushAlert({
          id: `live-delay-${ev.rakeId}-${Date.now()}`,
          type: 'delay', rakeId: ev.rakeId, zoneId: ev.zoneId,
          timestamp: new Date().toISOString(), valueSeconds: ev.dwellSeconds,
          reason: `Dwell exceeded zone limit (${Math.floor(ev.dwellSeconds / 60)}m)`,
          isLive: true,
        });
      }
      if (!ev.delayed) isDelayedRef.current.set(ev.rakeId, false);

      if (ev.idleSeconds > IDLE_ALERT_SECS) {
        const lastFired = lastIdleAlertRef.current.get(ev.rakeId) ?? 0;
        if (Date.now() - lastFired > IDLE_COOLDOWN_MS) {
          lastIdleAlertRef.current.set(ev.rakeId, Date.now());
          pushAlert({
            id: `live-idle-${ev.rakeId}-${Date.now()}`,
            type: 'idle', rakeId: ev.rakeId, zoneId: ev.zoneId,
            timestamp: new Date().toISOString(), valueSeconds: ev.idleSeconds,
            reason: `Idle for ${Math.floor(ev.idleSeconds / 60)}m in ${ev.zoneId ?? 'zone'}`,
            isLive: true,
          });
        }
      }
      if (!ev.zoneId) lastIdleAlertRef.current.delete(ev.rakeId);
    });

    const offStale = onStale(ev => {
      setRakes(prev => prev.map(r =>
        r.rakeId === ev.rakeId ? { ...r, stale: 1 } : r
      ));
      pushAlert({
        id: `live-stale-${ev.rakeId}-${Date.now()}`,
        type: 'stale', rakeId: ev.rakeId, zoneId: null,
        timestamp: new Date().toISOString(), valueSeconds: ev.secsSinceLastPing,
        reason: `No GPS signal for ${Math.round(ev.secsSinceLastPing / 60)}m`,
        isLive: true,
      });
    });

    const offActivity = onActivity((ev: ActivityEvent) => {
      setActivityLog(prev => [ev, ...prev].slice(0, 200));
    });

    return () => { offPos(); offStale(); offActivity(); socket.disconnect(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function pushAlert(item: AlertItem) {
    setAlerts(prev => [item, ...prev].slice(0, 60));
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="flex flex-col h-screen bg-gray-900 text-gray-100 overflow-hidden">
      <TopBar page={page} onPageChange={setPage} connected={connected} />

      {/* ── Non-playback pages: persistent map + right content panel ── */}
      <div className={`flex flex-1 overflow-hidden ${page === 'playback' ? 'hidden' : ''}`}>

        {/* LEFT: Live map — always visible */}
        <div className="flex-1 relative min-h-0">
          <MapView zones={zones} rakes={rakes} />
        </div>

        {/* RIGHT: Page-specific content */}
        <div className="w-[40%] min-w-[320px] max-w-[520px] flex flex-col bg-gray-800 border-l border-gray-700 overflow-hidden">
          {page === 'live'      && <LivePage      kpis={kpis} rakes={rakes} />}
          {page === 'fleet'     && <FleetPage     rakes={rakes} />}
          {page === 'analytics' && <AnalyticsPage tatDist={tatDist} idleByZone={idleByZone} kpis={kpis} rakes={rakes} />}
          {page === 'alerts'    && <AlertsPage    alerts={alerts} activityLog={activityLog} />}
        </div>
      </div>

      {/* ── Playback page: full-width with its own map ── */}
      {playbackMounted && (
        <div className={`flex flex-1 overflow-hidden ${page !== 'playback' ? 'hidden' : ''}`}>
          <PlaybackView zones={zones} rakes={rakes} />
        </div>
      )}
    </div>
  );
}

// MySQL DECIMAL cols come back as strings — normalise to numbers
function normaliseRake(r: Rake): Rake {
  return {
    ...r,
    lat:          r.lat          != null ? parseFloat(String(r.lat))          : null,
    lng:          r.lng          != null ? parseFloat(String(r.lng))          : null,
    speed:        r.speed        != null ? parseFloat(String(r.speed))        : null,
    heading:      r.heading      != null ? parseFloat(String(r.heading))      : null,
    dwellSeconds: r.dwellSeconds != null ? Number(r.dwellSeconds)             : 0,
    idleSeconds:  r.idleSeconds  != null ? Number(r.idleSeconds)              : 0,
    is_delayed:   Number(r.is_delayed  ?? 0),
    stale:        Number(r.stale       ?? 0),
  };
}
