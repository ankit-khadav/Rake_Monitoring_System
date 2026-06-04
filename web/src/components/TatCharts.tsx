import {
  BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTip,
  ResponsiveContainer, Cell,
} from 'recharts';
import type { TatBucket, IdleByZone } from '../types';

const PALETTE = ['#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444'];
const TIP_STYLE = { background: '#1f2937', border: '1px solid #374151', color: '#f3f4f6', fontSize: 12 };

interface Props {
  tatDistribution: TatBucket[];
  idleByZone: IdleByZone[];
}

export default function TatCharts({ tatDistribution, idleByZone }: Props) {
  const idleData = idleByZone.map(z => ({
    zoneId: z.zoneId,
    idleMin: Math.round(z.idleSeconds / 60),
  }));

  return (
    <div className="flex gap-3 h-full px-3 py-2">
      {/* TAT distribution */}
      <div className="flex-1 flex flex-col">
        <p className="text-xs text-gray-400 mb-1">TAT Distribution (completed events)</p>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={tatDistribution} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
            <XAxis dataKey="bucket" tick={{ fill: '#9ca3af', fontSize: 10 }} />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} allowDecimals={false} />
            <RechartsTip contentStyle={TIP_STYLE} />
            <Bar dataKey="count" fill="#3b82f6" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Idle by zone */}
      <div className="flex-1 flex flex-col">
        <p className="text-xs text-gray-400 mb-1">Idle by Zone (minutes)</p>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={idleData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }}>
            <XAxis dataKey="zoneId" tick={{ fill: '#9ca3af', fontSize: 10 }} />
            <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} allowDecimals={false} />
            <RechartsTip
              formatter={(v: unknown) => [`${String(v)}m`, 'Idle']}
              contentStyle={TIP_STYLE}
            />
            <Bar dataKey="idleMin" radius={[3, 3, 0, 0]}>
              {idleData.map((_, i) => (
                <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
