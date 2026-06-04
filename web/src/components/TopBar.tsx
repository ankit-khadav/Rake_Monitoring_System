export type Page = 'live' | 'fleet' | 'analytics' | 'alerts' | 'playback';

interface Props {
  page:       Page;
  onPageChange: (p: Page) => void;
  connected:  boolean;
}

const NAV: { id: Page; icon: string; label: string }[] = [
  { id: 'live',      icon: '📍', label: 'Live'      },
  { id: 'fleet',     icon: '🚂', label: 'Fleet'     },
  { id: 'analytics', icon: '📊', label: 'Analytics' },
  { id: 'alerts',    icon: '🔔', label: 'Alerts'    },
  { id: 'playback',  icon: '⏮', label: 'Playback'  },
];

export default function TopBar({ page, onPageChange, connected }: Props) {
  return (
    <header className="flex items-center gap-4 px-4 h-12 bg-gray-800 border-b border-gray-700 shrink-0 z-20">
      {/* Brand */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-base font-bold tracking-tight text-white">🚂 Rake Live Tracking</span>
        <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-400 animate-pulse' : 'bg-red-500'}`} />
        <span className="text-xs text-gray-400 hidden sm:block">{connected ? 'Live' : 'Disconnected'}</span>
      </div>

      {/* Nav */}
      <nav className="flex gap-0.5 flex-1 justify-center">
        {NAV.map(n => (
          <button
            key={n.id}
            onClick={() => onPageChange(n.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              page === n.id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            <span className="text-sm">{n.icon}</span>
            <span className="hidden sm:block">{n.label}</span>
          </button>
        ))}
      </nav>

      {/* Clock */}
      <div className="text-xs text-gray-500 font-mono shrink-0 hidden md:block">
        {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
      </div>
    </header>
  );
}
