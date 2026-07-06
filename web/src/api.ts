import axios from 'axios';
import { io } from 'socket.io-client';
import type {
  Rake, ZoneFeatureCollection, KPIs, TatBucket,
  IdleByZone, Position, Alert, PositionEvent, StaleEvent, ActivityEvent,
  EventsResponse,
} from './types';

const http = axios.create({ baseURL: 'http://localhost:5000/api', timeout: 10_000 });

export const fetchRakes        = (): Promise<Rake[]>               => http.get<Rake[]>('/rakes').then(r => r.data);
export const fetchZones        = (): Promise<ZoneFeatureCollection> => http.get<ZoneFeatureCollection>('/zones').then(r => r.data);
export const fetchKpis         = (): Promise<KPIs>                 => http.get<KPIs>('/kpis').then(r => r.data);
export const fetchTatDist      = (): Promise<TatBucket[]>          => http.get<TatBucket[]>('/analytics/tat-distribution').then(r => r.data);
export const fetchIdleByZone   = (): Promise<IdleByZone[]>         => http.get<IdleByZone[]>('/analytics/idle-by-zone').then(r => r.data);
export const fetchAlerts       = (): Promise<Alert[]>              => http.get<Alert[]>('/alerts').then(r => r.data);

export const fetchEvents = (
  start: string, end: string, rakeId?: string,
): Promise<EventsResponse> =>
  http.get<EventsResponse>('/events', { params: { start, end, rakeId } }).then(r => r.data);

export const fetchPositions = (
  rakeId: string,
  start?: string,
  end?: string,
): Promise<Position[]> =>
  http.get<Position[]>('/positions', { params: { rakeId, start, end } }).then(r => r.data);

// ---------------------------------------------------------------------------
// Socket.io client — lazy connect so the shell works without the API running
// ---------------------------------------------------------------------------
export const socket = io('http://localhost:5000', {
  autoConnect:          false,
  reconnection:         true,
  reconnectionDelay:    1_000,
  reconnectionDelayMax: 5_000,
  reconnectionAttempts: Infinity,
  transports:           ['websocket', 'polling'],
});

export function onPosition(cb: (e: PositionEvent) => void): () => void {
  socket.on('position', cb);
  return () => { socket.off('position', cb); };
}

export function onStale(cb: (e: StaleEvent) => void): () => void {
  socket.on('stale', cb);
  return () => { socket.off('stale', cb); };
}

export function onActivity(cb: (e: ActivityEvent) => void): () => void {
  socket.on('activity', cb);
  return () => { socket.off('activity', cb); };
}
