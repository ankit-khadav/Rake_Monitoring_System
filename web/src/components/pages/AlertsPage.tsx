import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import type { AlertItem, AlertType, ActivityEvent } from '../../types';

const ALERT_STYLE: Record<AlertType, { pill: string; icon: string; row: string }> = {
  delay: { pill: 'bg-yellow-900/50 text-yellow-300 border-yellow-700/40', icon: '⚠',  row: 'border-l-2 border-yellow-500/50' },
  idle:  { pill: 'bg-orange-900/50 text-orange-300 border-orange-700/40', icon: '⏸', row: 'border-l-2 border-orange-500/50' },
  stale: { pill: 'bg-red-900/50    text-red-300    border-red-700/40',    icon: '📡', row: 'border-l-2 border-red-500/50'    },
};

const ACTIVITY_STYLE: Record<ActivityEvent['type'], { bg: string; icon: string }> = {
  zone_entry: { bg: 'text-green-400', icon: '→' },
  zone_exit:  { bg: 'text-blue-400',  icon: '←' },
  delay:      { bg: 'text-red-400',   icon: '⚠' },
  stale:      { bg: 'text-gray-400',  icon: '📡' },
};

interface Props {
  alerts:      AlertItem[];
  activityLog: ActivityEvent[];
}

type Tab = 'alerts' | 'activity';

export default function AlertsPage({ alerts, activityLog }: Props) {
  const [tab, setTab] = useState<Tab>('alerts');

  const delayCount = alerts.filter(a => a.type === 'delay').length;
  const idleCount  = alerts.filter(a => a.type === 'idle').length;
  const staleCount = alerts.filter(a => a.type === 'stale').length;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-gray-700">
        <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Alerts & Activity</h2>
        <div className="flex gap-2 mt-2 flex-wrap">
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-yellow-900/50 text-yellow-300">⚠ {delayCount} delay</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-900/50 text-orange-300">⏸ {idleCount} idle</span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-900/50    text-red-300">📡 {staleCount} stale</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-700 px-4 gap-1 pt-1">
        {([
          { id: 'alerts',   label: `Alerts (${alerts.length})` },
          { id: 'activity', label: `Activity (${activityLog.length})` },
        ] as { id: Tab; label: string }[]).map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs rounded-t-md transition-colors ${
              tab === t.id
                ? 'bg-gray-900 text-white border border-b-0 border-gray-600'
                : 'text-gray-400 hover:text-white'
            }`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {tab === 'alerts' && (
          <div>
            {alerts.length === 0 ? (
              <div className="text-center text-gray-500 text-sm py-12">
                <div className="text-3xl mb-2">✅</div>
                No alerts — everything is running normally
              </div>
            ) : (
              <ul className="divide-y divide-gray-700/50">
                {alerts.map(a => {
                  const s = ALERT_STYLE[a.type];
                  return (
                    <li key={a.id} className={`px-4 py-3 hover:bg-gray-700/20 ${s.row}`}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border ${s.pill}`}>
                          {s.icon} {a.type.toUpperCase()}
                        </span>
                        {a.isLive && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-900/40 text-blue-300 border border-blue-700/30 animate-pulse">
                            LIVE
                          </span>
                        )}
                        <span className="text-xs text-gray-500 ml-auto">
                          {formatDistanceToNow(new Date(a.timestamp), { addSuffix: true })}
                        </span>
                      </div>
                      <div className="font-mono font-bold text-sm text-white">{a.rakeId}</div>
                      {a.zoneId && <div className="text-xs text-gray-400 mt-0.5">{a.zoneId}</div>}
                      <div className="text-xs text-gray-300 mt-0.5">{a.reason}</div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {tab === 'activity' && (
          <div>
            {activityLog.length === 0 ? (
              <div className="text-center text-gray-500 text-sm py-12">
                <div className="text-3xl mb-2">📡</div>
                Waiting for backend events…
              </div>
            ) : (
              <ul className="divide-y divide-gray-700/40">
                {activityLog.map((e, i) => {
                  const s = ACTIVITY_STYLE[e.type] ?? ACTIVITY_STYLE.zone_entry;
                  return (
                    <li key={i} className="flex items-start gap-3 px-4 py-2.5 hover:bg-gray-700/20">
                      <span className={`text-sm shrink-0 ${s.bg}`}>{s.icon}</span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-gray-200 leading-snug">{e.detail}</div>
                        <div className="text-[10px] text-gray-500 mt-0.5">
                          {formatDistanceToNow(new Date(e.ts), { addSuffix: true })}
                        </div>
                      </div>
                      <span className={`text-[10px] shrink-0 ${s.bg} opacity-70 font-mono`}>
                        {e.type.replace('_', ' ')}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
