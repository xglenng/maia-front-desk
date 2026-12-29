'use client';

import WebsiteDesignEditor from '@/components/website-design-editor';

export default function WebsiteSettingsPage() {
  return <main style={{ maxWidth: 1040, padding: '24px 16px', margin: 'auto' }}>
    <a href="/settings">← Settings</a>
    <WebsiteDesignEditor/>
  </main>;
}
