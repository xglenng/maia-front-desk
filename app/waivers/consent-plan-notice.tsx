'use client';

import { useSession } from '@/components/session-gate';

export default function ConsentPlanNotice() {
  const user = useSession();

  return <aside className="forms-plan-notice" aria-label="Consent forms plan availability">
    <div>
      <strong>Consent forms</strong>
      <p>Professional and Premium include consent forms. {user?.role !== 'OWNER' && 'Ask your studio owner to review the available plans.'}</p>
    </div>
    {user?.role === 'OWNER' && <a href="/settings/billing">View upgrade plans</a>}
  </aside>;
}
