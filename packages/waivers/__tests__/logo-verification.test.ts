import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getTableName } from 'drizzle-orm';
import { studioLogoAssets } from '@/packages/db/src/schema';
import { isMissingStudioLogoTable } from '../studio-logo-schema';

test('studio logo schema is versioned and constrains uploaded image assets', () => {
  assert.equal(getTableName(studioLogoAssets), 'studio_logo_assets');
  const journal = JSON.parse(readFileSync('packages/db/drizzle/meta/_journal.json', 'utf8'));
  assert.ok(journal.entries.some((entry: { tag: string }) => entry.tag === '0025_studio_logo_assets'));
  const migration = readFileSync('packages/db/drizzle/0025_studio_logo_assets.sql', 'utf8');
  for (const constraint of ['REFERENCES "organizations"', "= 'image/webp'", 'BETWEEN 1 AND 524288', 'studio_logo_assets_one_active_per_org_uidx']) assert.ok(migration.includes(constraint));
  // Actual table queries and migration journal counts run in baseline-postgres
  // against its disposable fixture, never the ambient DATABASE_URL.
});
test('logo schema fallback handles only a missing logo table', () => {
  assert.equal(isMissingStudioLogoTable({ code: '42P01', message: 'relation studio_logo_assets does not exist' }), true);
  assert.equal(isMissingStudioLogoTable({ code: '42P01', message: 'relation clients does not exist' }), false);
  assert.equal(isMissingStudioLogoTable({ code: '42501', message: 'studio_logo_assets permission denied' }), false);
});
