import UiIcon, { type IconName } from './ui-icon';
import styles from './studio-navigation.module.css';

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

export function SettingsNavigation({ owner, inSettings }: { owner: boolean; inSettings: boolean }) {
  return <aside className={styles.sidebar}>
    <nav className={styles.links} aria-label="Main navigation">
      {[...studioMainLinks, ...studioUtilityLinks(owner)].map(({ label, icon, href }) => (
        <a key={href} href={href} title={label} aria-label={label} aria-current={inSettings && href === '/settings' ? 'page' : undefined}>
          <UiIcon name={icon} /><span>{label}</span>
        </a>
      ))}
    </nav>
  </aside>;
}
