// ---------------------------------------------------------------------------
// Demo display scale. Real dwell seconds × SCALE → displayed minutes.
// Calibrated against the live steady-state average (~260s real with the
// normal + 2-delay-rake mix) so the TAT KPI reads ~20-24 min.
//   Real ~260s avg × 5 = 1300s ≈ 22 min   (TAT average — target band)
//   8 min limit  × 5      = 40 min          (zone dwell limit)
//   Delay rake ~530s × 5  = 2650s ≈ 44 min  (over limit)
// ---------------------------------------------------------------------------
export const SCALE = 5;

export function fmtScaled(realSecs: number | null | undefined): string {
  const s = Math.round(Number(realSecs ?? 0) * SCALE);
  if (!s || isNaN(s) || s <= 0) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// Scale zone dwell limit for display
export function scaledLimitMins(dbMins: number): number {
  return Math.round(dbMins * SCALE);
}
