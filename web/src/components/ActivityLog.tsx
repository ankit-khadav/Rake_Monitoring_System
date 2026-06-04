import { formatDistanceToNow } from 'date-fns';
import type { ActivityEvent } from '../types';

type EventType = ActivityEvent['type'];

const STYLE: Record<EventType, { pill: string; icon: string }> = {
  zone_entry: { pill: 'bg-green-900/50 text-green-300 border border-green-700/40',   icon: '→' },
  zone_exit:  { pill: 'bg-blue-900/50  text-blue-300  border border-blue-700/40',   icon: '←' },
  delay:      { pill: 'bg-red-900/60   text-red-300   border border-red-700/50 font-bold', icon: '⚠' },
  stale:      { pill: 'bg-gray-700/60  text-gray-300  border border-gray-600/40',   icon: '📡' },
};

interface Props { events: ActivityEvent[] }

export default function ActivityLog({ events }: Props) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1 border-b border-gray-700 shrink-0">
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
          Backend Activity
        </span>
        <span className="flex items-center gap-1.5 text-xs text-gray-500">
          <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse inline-block" />
          live
        </span>
      </div>

      <ul className="overflow-y-auto flex-1 text-xs font-mono divide-y divide-gray-700/50">
        {events.length === 0 ? (
          <li className="px-3 py-4 text-center text-gray-500">
            Waiting for events… start the simulator
          </li>
        ) : (
          events.map((e, i) => {
            const s = STYLE[e.type] ?? STYLE.zone_entry;
            return (
              <li key={i} className="flex items-start gap-2 px-3 py-1.5 hover:bg-gray-700/20 transition-colors">
                <span className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[10px] ${s.pill}`}>
                  {s.icon} {e.type.replace('_', ' ').toUpperCase()}
                </span>
                <span className="flex-1 text-gray-200 leading-tight">{e.detail}</span>
                <span className="shrink-0 text-gray-600 text-[10px] whitespace-nowrap">
                  {formatDistanceToNow(new Date(e.ts), { addSuffix: true })}
                </span>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
