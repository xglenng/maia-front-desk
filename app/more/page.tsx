'use client';

import { useSession } from '@/components/session-gate';
import { studioUtilityLinks } from '@/components/studio-navigation';
import UiIcon, { type IconName } from '@/components/ui-icon';
import styles from './more.module.css';

const firstRoutes = ['/items', '/transactions', '/waivers'];

type MenuLink = { label: string; href: string; icon: IconName };

export default function More() {
  const user = useSession();
  const owner = user?.role === 'OWNER';
  const studioLinks = studioUtilityLinks(owner);
  const firstLinks = studioLinks.filter(link => firstRoutes.includes(link.href))
    .sort((a, b) => firstRoutes.indexOf(a.href) - firstRoutes.indexOf(b.href));
  const otherLinks: MenuLink[] = [
    ...studioLinks.filter(link => !firstRoutes.includes(link.href) && link.href !== '/onboarding'),
    { label: 'My services & pricing', href: '/settings/services', icon: 'services' },
    ...(owner ? [
      { label: 'Banking', href: '/banking', icon: 'bank' } as const,
      { label: 'Team & invitations', href: '/settings/team', icon: 'clients' } as const,
    ] : []),
    { label: 'Help & support', href: '/help', icon: 'help' },
  ];

  return (
    <main className={styles.page}>
      <h1>More</h1>
      <nav aria-label="More destinations">
        <MenuGroup label="My studio" links={firstLinks} />
        <MenuGroup label="More tools" links={otherLinks} />
      </nav>
      {user && <p className={styles.identity}>Signed in as {user.name} · {owner ? 'Studio owner' : 'Artist'}</p>}
    </main>
  );
}

function MenuGroup({ label, links }: { label: string; links: MenuLink[] }) {
  return (
    <section className={styles.group} aria-label={label}>
      <h2>{label}</h2>
      <ul>
        {links.map(({ label, href, icon }) => (
          <li key={href}>
            <a href={href} className={styles.link}>
              <span className={styles.icon}><UiIcon name={icon} /></span>
              <span>{label}</span>
              <span className={styles.chevron} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
