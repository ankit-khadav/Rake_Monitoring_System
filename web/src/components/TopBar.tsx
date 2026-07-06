export type Page  = 'live' | 'fleet' | 'analytics' | 'alerts' | 'playback';
export type Theme = 'dark' | 'light';

interface Props {
  page:          Page;
  onPageChange:  (p: Page) => void;
  connected:     boolean;
  theme:         Theme;
  onThemeToggle: () => void;
}

const NAV: { id: Page; label: string }[] = [
  { id: 'live',      label: 'Live'      },
  { id: 'fleet',     label: 'Fleet'     },
  { id: 'analytics', label: 'Analytics' },
  { id: 'alerts',    label: 'Alerts'    },
  { id: 'playback',  label: 'Playback'  },
];

export default function TopBar({ page, onPageChange, connected, theme, onThemeToggle }: Props) {
  return (
    <header style={{
      display:       'flex',
      alignItems:    'center',
      height:        '50px',
      padding:       '0 20px',
      gap:           '24px',
      background:    'var(--surface)',
      borderBottom:  '1px solid var(--border)',
      flexShrink:    0,
      zIndex:        20,
      fontFamily:    "'IBM Plex Sans', sans-serif",
    }}>

      {/* Brand */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
        <span style={{ fontSize: '16px', lineHeight: 1 }}>🚂</span>
        <div>
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)', letterSpacing: '0.01em', lineHeight: 1.2 }}>
            Rake Monitoring
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-2)', marginTop: '1px', letterSpacing: '0.01em' }}>
            Live tracking system
          </div>
        </div>
      </div>

      {/* Divider */}
      <div style={{ width: '1px', height: '26px', background: 'var(--border)', flexShrink: 0 }} />

      {/* Nav tabs */}
      <nav style={{ display: 'flex', gap: '2px' }}>
        {NAV.map(n => {
          const active = page === n.id;
          return (
            <button
              key={n.id}
              onClick={() => onPageChange(n.id)}
              style={{
                padding:      '5px 13px',
                fontSize:     '13px',
                fontWeight:   active ? 600 : 400,
                fontFamily:   "'IBM Plex Sans', sans-serif",
                color:        active ? 'var(--surface)' : 'var(--text-2)',
                background:   active ? 'var(--accent)' : 'transparent',
                border:       '1px solid',
                borderColor:  active ? 'var(--accent)' : 'transparent',
                borderRadius: '5px',
                cursor:       'pointer',
                transition:   'all 0.15s ease',
                lineHeight:   1,
              }}
              onMouseEnter={e => { if (!active) { (e.currentTarget as HTMLButtonElement).style.color = 'var(--text)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)'; } }}
              onMouseLeave={e => { if (!active) { (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-2)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'transparent'; } }}
            >
              {n.label}
            </button>
          );
        })}
      </nav>

      <div style={{ flex: 1 }} />

      {/* Theme toggle */}
      <button
        onClick={onThemeToggle}
        title="Toggle light / dark mode"
        style={{
          display:      'flex',
          alignItems:   'center',
          gap:          '8px',
          padding:      '5px 10px',
          fontSize:     '12px',
          fontFamily:   "'IBM Plex Sans', sans-serif",
          color:        'var(--text-2)',
          background:   'var(--surface2)',
          border:       '1px solid var(--border)',
          borderRadius: '5px',
          cursor:       'pointer',
          transition:   'all 0.15s',
          flexShrink:   0,
        }}
        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--accent)'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--text)'; }}
        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-2)'; }}
      >
        {/* Toggle track */}
        <span style={{
          position: 'relative', display: 'inline-block',
          width: '28px', height: '15px', borderRadius: '8px',
          background: theme === 'dark' ? 'var(--surface2)' : 'var(--accent)',
          border: '1px solid var(--border)',
          transition: 'background 0.2s',
        }}>
          <span style={{
            position: 'absolute', top: '2px',
            left: theme === 'dark' ? '2px' : '13px',
            width: '9px', height: '9px', borderRadius: '50%',
            background: theme === 'dark' ? 'var(--text-2)' : 'white',
            transition: 'left 0.2s ease',
          }} />
        </span>
        <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
      </button>

      {/* Connection */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
        <span style={{
          width: '7px', height: '7px', borderRadius: '50%',
          background: connected ? 'var(--green)' : 'var(--red)',
          display: 'inline-block', flexShrink: 0,
        }} />
        <span style={{ fontSize: '12px', color: 'var(--text-2)' }}>
          {connected ? 'Connected' : 'Offline'}
        </span>
      </div>
    </header>
  );
}
