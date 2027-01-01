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
