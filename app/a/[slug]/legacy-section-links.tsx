'use client';

import { useEffect } from 'react';

export default function LegacySectionLinks({ homeHref }: { homeHref: string }) {
  useEffect(() => {
    function redirectSection() {
      const { hash } = window.location;
      if (hash === '#services' || hash === '#contact') {
        window.location.replace(`${homeHref}/${hash.slice(1)}`);
      } else if (hash === '#requests' || /^#request-[a-f0-9-]{36}$/i.test(hash)) {
        window.location.replace(`${homeHref}/book${hash}`);
      }
    }
    redirectSection();
    window.addEventListener('hashchange', redirectSection);
    return () => window.removeEventListener('hashchange', redirectSection);
  }, [homeHref]);
  return null;
}
