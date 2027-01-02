
import Link from 'next/link';
import UiIcon, { type IconName } from './ui-icon';
import { useEffect, useState } from 'react';
import './studio-sidebar.css';

const sidebarPreferenceKey = 'maia-studio-sidebar-collapsed';

export const studioMainLinks = [
  { label: 'Overview', icon: 'dashboard', href: '/' },
  { label: 'Calendar', icon: 'calendar', href: '/?view=Calendar' },
  { label: 'Inbox', icon: 'inbox', href: '/inbox' },
  { label: 'Clients', icon: 'clients', href: '/?view=Clients' },
] as const;

export function studioUtilityLinks(owner: boolean, artistId?: string): { label: string; icon: IconName; href: string }[] {
  const artist = artistId === undefined ? '' : `?artistId=${encodeURIComponent(artistId)}`;
  const links: { label: string; icon: IconName; href: string }[] = [
    { label: 'Transactions', icon: 'card', href: '/transactions' },
    ...(owner ? [{ label: 'Banking', icon: 'bank', href: '/banking' } as const] : []),
    { label: 'Invoices', icon: 'document', href: '/invoices' },
    { label: 'Checkout', icon: 'checkout', href: `/checkout${artist}` },
    { label: 'Items & services', icon: 'more', href: `/items${artist}` },
    { label: 'Forms', icon: 'document', href: '/waivers' },
  ];
  if (owner) links.push(
    { label: 'Activation', icon: 'check', href: '/onboarding' },
    { label: 'Settings', icon: 'settings', href: '/settings' },
  );
  return links;
}


type SidebarProps = {
  owner: boolean;
  artistId: string;
  artist?: { displayName: string; aiMode: string };
  organizationName?: string;
  artists: { id: string; displayName: string }[];
  loading: boolean;
  unread?: number;
  aiReplies?: boolean;
  path?: string;
  view?: string;
  onViewChange?: (view: 'Overview' | 'Calendar' | 'Clients') => void;
  onArtistChange: (id: string) => void;
};

export function StudioSidebar({
  owner, artistId, artist, organizationName, artists, loading, unread = 0,
  aiReplies, path = '/', view, onViewChange, onArtistChange,
}: SidebarProps) {
  const [aiEnabled, setAiEnabled] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(window.localStorage.getItem(sidebarPreferenceKey) === 'true'); } catch {}
  }, []);

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem(sidebarPreferenceKey, String(next)); } catch {}
  }

  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  const initials = artist?.displayName.trim().split(/\s+/).filter(Boolean)
    .slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'AI';
  const replyMode = !artist ? 'Loading reply mode…'
    : artist.aiMode === 'DRAFT' ? 'Active · Draft mode'
    : artist.aiMode === 'ASSISTED' ? 'Active · Assisted mode'
    : artist.aiMode === 'AUTONOMOUS' ? 'Active · Automatic mode'
    : 'Reply mode unavailable';

  return (
    <aside className="sidebar" aria-label="Studio navigation" data-collapsed={collapsed}>
      <div className="sidebar-heading">
        <div className="brand"><div className="brand-mark">✦</div><div><strong>MAIA</strong><span>AI Receptionist</span></div></div>
        <button type="button" className="sidebar-toggle" aria-label={toggleLabel} title={toggleLabel} aria-expanded={!collapsed} onClick={toggleSidebar}>
          <span aria-hidden="true">{collapsed ? '›' : '‹'}</span>
        </button>
      </div>
      <div className="artist-card">
        <div className="avatar">{initials}</div>
        <div><strong>{artist?.displayName ?? 'Artist'}</strong><span>{organizationName ?? 'Organization'}</span></div>
        <select aria-label="Switch artist" value={artistId || artists[0]?.id || ''} onChange={event => onArtistChange(event.target.value)} disabled={loading || artists.length < 2}>
          {artists.map(option => <option key={option.id} value={option.id}>{option.displayName}</option>)}
        </select>
      </div>
      <nav aria-label="Main navigation">
        {studioMainLinks.map(({ label, icon, href }) => {
          const content = <><span className="nav-icon"><UiIcon name={icon} /></span><span className="nav-label">{label}</span></>;
          if (label !== 'Inbox' && onViewChange) {
            return <button type="button" key={label} aria-label={label} title={label} aria-current={view === label ? 'page' : undefined} className={view === label ? 'nav-item active' : 'nav-item'} onClick={() => onViewChange(label)}>{content}</button>;
          }
          const target = label !== 'Inbox' && artistId ? `${href}${href.includes('?') ? '&' : '?'}artistId=${encodeURIComponent(artistId)}` : href;
          const active = label === 'Inbox' && path === href;
          return <Link prefetch={false} key={label} href={target} className={active ? 'nav-item active' : 'nav-item'} aria-current={active ? 'page' : undefined} aria-label={label} title={label}>
            {content}{label === 'Inbox' && unread > 0 && <span className="nav-badge">{unread}</span>}
          </Link>;
        })}
      </nav>
      <div className="sidebar-bottom">
        {studioUtilityLinks(owner, artistId).map(({ label, icon, href }) => {
          const route = href.split('?')[0];
          const active = path === route || ((route === '/settings' || route === '/waivers') && path.startsWith(route + '/'));
          return <Link prefetch={false} key={href} href={href} aria-label={label} title={label} aria-current={active ? 'page' : undefined} className={active ? 'nav-item active' : 'nav-item'}>
            <span className="nav-icon"><UiIcon name={icon} /></span><span className="nav-label">{label}</span>
          </Link>;
        })}
        {aiReplies && <div className="ai-status">
          <span className={aiEnabled ? 'status-dot' : 'status-dot off'} />
          <div><strong>AI receptionist</strong><span>{aiEnabled ? replyMode : 'Paused'}</span></div>
          <button type="button" onClick={() => setAiEnabled(!aiEnabled)}>{aiEnabled ? 'ON' : 'OFF'}</button>
        </div>}
      </div>
    </aside>
  );
}
