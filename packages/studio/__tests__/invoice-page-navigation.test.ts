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

test('Inbox uses the shared studio navigation', () => {
  assert.equal(hasStudioSidebar('/inbox'), true);
});

test('navigation entry points use the client router rather than reload the session gate', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const path of ['components/studio-navigation.tsx', 'app/more/page.tsx']) {
    const source = await readFile(path, 'utf8');
    assert.match(source, /import Link from 'next\/link'/);
    assert.doesNotMatch(source, /<a\s/);
  }
  const session = await readFile('components/session-gate.tsx', 'utf8');
  const mobile = session.slice(session.indexOf('<nav className="mobile-nav"'), session.indexOf('<Fragment key='));
  assert.equal((mobile.match(/<Link\s/g) ?? []).length, 5);
  assert.doesNotMatch(mobile, /<a\s/);
});
