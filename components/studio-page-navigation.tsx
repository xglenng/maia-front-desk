'use client';

import { useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { usePlanFeatures } from './plan-features';
import { RefreshContext } from './page-refresh';
import { useSession } from './session-gate';
import { StudioSidebar } from './studio-navigation';
import { hasStudioSidebar } from './studio-sidebar-paths';

type SidebarData = {
  artist: { id: string; displayName: string; aiMode: string };
  artists: { id: string; displayName: string }[];
  organization: { name: string } | null;
  conversations: { unreadCount: number }[];
};

export default function StudioPageNavigation({ children }: { children: ReactNode }) {
  const path = usePathname();
  const user = useSession();
  const fullStudioShell = useContext(RefreshContext);
  if (!fullStudioShell || !user?.organization_id || !hasStudioSidebar(path)) return children;
  return <StudioPage key={user.organization_id} path={path} owner={user.role === 'OWNER'}>{children}</StudioPage>;
}

function StudioPage({ path, owner, children }: { path: string; owner: boolean; children: ReactNode }) {
  const [artistId, setArtistId] = useState('');
  const [data, setData] = useState<SidebarData | null>(null);
  const [loading, setLoading] = useState(true);
  const features = usePlanFeatures();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const query = artistId ? `?artistId=${encodeURIComponent(artistId)}` : '';
    fetch(`/api/dashboard${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load sidebar details');
        const next: SidebarData = await response.json();
        if (!controller.signal.aborted) setData(next);
      })
      .catch(() => { if (!controller.signal.aborted) setArtistId(''); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [artistId]);

  return (
    <>
      <StudioSidebar owner={owner} path={path} artistId={artistId || data?.artist.id || ''}
        artist={data?.artist} organizationName={data?.organization?.name} artists={data?.artists ?? []}
        loading={loading} unread={data?.conversations.reduce((sum, conversation) => sum + conversation.unreadCount, 0)}
        aiReplies={features?.aiReplies} onArtistChange={setArtistId} />
      <div className="studio-sidebar-content">{children}</div>
    </>
  );
}
