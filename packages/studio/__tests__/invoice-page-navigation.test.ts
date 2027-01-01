import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasStudioSidebar } from '../../../components/studio-sidebar-paths';

test('studio invoices use the shared navigation without matching public invoice routes', () => {
  assert.equal(hasStudioSidebar('/invoices'), true);
  assert.equal(hasStudioSidebar('/invoices/details'), true);
  assert.equal(hasStudioSidebar('/invoice/example'), false);
  assert.equal(hasStudioSidebar('/invoices-preview'), false);
});

test('Banking uses the shared studio navigation', () => {
  assert.equal(hasStudioSidebar('/banking'), true);
  assert.equal(hasStudioSidebar('/banking-preview'), false);
});

test('Inbox uses shared navigation without matching unrelated routes', () => {
  assert.equal(hasStudioSidebar('/inbox'), true);
  assert.equal(hasStudioSidebar('/inbox-preview'), false);
});

// Full document navigation remounts SessionGate and flashes its startup screen.
test('studio navigation stays within the client router', async () => {
  const { readFile } = await import('node:fs/promises');
  const sidebar = await readFile('components/studio-navigation.tsx', 'utf8');
  assert.match(sidebar, /import Link from 'next\/link'/);
  assert.doesNotMatch(sidebar, /<a\s/);
  const session = await readFile('components/session-gate.tsx', 'utf8');
  const mobile = session.slice(session.indexOf('<nav className="mobile-nav"'), session.indexOf('<Fragment key='));
  assert.equal((mobile.match(/<Link\s/g) ?? []).length, 5);
  assert.doesNotMatch(mobile, /<a\s/);
  const inbox = await readFile('app/inbox/inbox.css', 'utf8');
  assert.doesNotMatch(inbox, /body:has\(\.conversation-open\)\s+\.mobile-nav\s*\{display:none/);
});
