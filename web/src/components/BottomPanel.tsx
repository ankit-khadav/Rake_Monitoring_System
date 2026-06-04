import { useState } from 'react';
import RakeTable from './RakeTable';
import TatCharts from './TatCharts';
import ActivityLog from './ActivityLog';
import type { Rake, TatBucket, IdleByZone, ActivityEvent } from '../types';

type BottomTab = 'rakes' | 'charts' | 'activity';

interface Props {
  rakes: Rake[];
  tatDist: TatBucket[];
  idleByZone: IdleByZone[];
  activityLog: ActivityEvent[];
}

export default function BottomPanel({ rakes, tatDist, idleByZone, activityLog }: Props) {
  const [tab, setTab] = useState<BottomTab>('rakes');

  const TABS: { id: BottomTab; label: string }[] = [
    { id: 'rakes',    label: `Rakes (${rakes.length})` },
    { id: 'charts',   label: 'Analytics' },
    { id: 'activity', label: `Activity${activityLog.length > 0 ? ` (${activityLog.length})` : ''}` },
  ];

  return (
    <div className="h-48 flex flex-col bg-gray-800 border-t border-gray-700 shrink-0">
      <div className="flex items-center gap-1 px-3 pt-1.5 border-b border-gray-700 shrink-0">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-1 text-xs rounded-t-md transition-colors ${
              tab === t.id
                ? 'bg-gray-900 text-white border border-b-0 border-gray-600'
                : 'text-gray-400 hover:text-white'
            }${t.id === 'activity' && activityLog.some(e => e.type === 'delay') ? ' text-red-400' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-hidden min-h-0">
        {tab === 'rakes'    && <RakeTable rakes={rakes} />}
        {tab === 'charts'   && <TatCharts tatDistribution={tatDist} idleByZone={idleByZone} />}
        {tab === 'activity' && <ActivityLog events={activityLog} />}
      </div>
    </div>
  );
}
