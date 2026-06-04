import { formatDistanceToNow } from 'date-fns';
import type { AlertItem, AlertType } from '../types';

const PILL: Record<AlertType, string> = {
  delay: 'bg-yellow-900/50 text-yellow-300 border border-yellow-700/40',
  idle:  'bg-orange-900/50 text-orange-300 border border-orange-700/40',
  stale: 'bg-red-900/50   text-red-300   border border-red-700/40',
};

const ICON: Record<AlertType, string> = {
  delay: '⚠',
  idle:  '⏸',
  stale: '📡',
};

interface Props { alerts: AlertItem[] }

export default function AlertsFeed({ alerts }: Props) {
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700 shrink-0">
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
          Alerts
        </span>
        {alerts.length > 0 && (
          <span className="text-xs text-gray-500">{alerts.length}</span>
        )}
      </div>

      <ul className="overflow-y-auto flex-1 divide-y divide-gray-700/60">
        {alerts.length === 0 ? (
          <li className="px-3 py-6 text-center text-gray-500 text-xs">No alerts yet</li>
        ) : (
          alerts.map(a => (
            <li key={a.id} className="px-3 py-2 hover:bg-gray-700/30 transition-colors">
              {/* Header row */}
              <div className="flex items-center gap-1.5 mb-1">
                <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${PILL[a.type]}`}>
                  {ICON[a.type]} {a.type.toUpperCase()}
                </span>
                {a.isLive && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-blue-900/40 text-blue-300 border border-blue-700/40 animate-pulse">
                    LIVE
                  </span>
                )}
              </div>

              {/* Rake + zone */}
              <div className="text-sm font-medium text-gray-100 font-mono">{a.rakeId}</div>
              {a.zoneId && (
                <div className="text-xs text-gray-400">{a.zoneId}</div>
              )}

              {/* Reason */}
              <div className="text-xs text-gray-300 mt-0.5">{a.reason}</div>

              {/* Timestamp */}
              <div className="text-xs text-gray-500 mt-0.5">
                {formatDistanceToNow(new Date(a.timestamp), { addSuffix: true })}
              </div>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
