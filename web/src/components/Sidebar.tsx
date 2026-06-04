import KpiPanel from './KpiPanel';
import AlertsFeed from './AlertsFeed';
import type { KPIs, AlertItem } from '../types';

interface Props {
  kpis: KPIs | null;
  alerts: AlertItem[];
}

export default function Sidebar({ kpis, alerts }: Props) {
  return (
    <aside className="w-72 flex flex-col bg-gray-800 border-l border-gray-700 shrink-0 overflow-hidden">
      <KpiPanel kpis={kpis} />
      <AlertsFeed alerts={alerts} />
    </aside>
  );
}
