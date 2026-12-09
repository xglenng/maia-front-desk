import test from 'node:test';
import assert from 'node:assert/strict';
import { availabilityOptions } from '../presentation';
test('single-day openings fill three options without duplicating or inventing slots', () => {
  const slots = ['2026-12-11T17:00:00Z', '2026-12-11T17:30:00Z', '2026-12-11T18:00:00Z'];
  assert.deepEqual(availabilityOptions([...slots, slots[0]], s => s, 'America/Denver'), slots);
  assert.deepEqual(availabilityOptions(slots.slice(0, 1), s => s, 'America/Denver'), slots.slice(0, 1));
  assert.deepEqual(availabilityOptions([], (s: string) => s, 'America/Denver'), []);
});
test('provider cap retains later days instead of exhausting the limit on the earliest day', () => {
  const firstDay = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2026, 11, 11, 7, i * 30)).toISOString());
  const later = ['2026-12-16T19:00:00.000Z', '2026-12-18T17:00:00.000Z'];
  const capped = availabilityOptions([...firstDay, ...later], s => s, 'America/Denver', 20);
  assert.equal(capped.length, 20);
  assert.deepEqual(availabilityOptions(capped, s => s, 'America/Denver'), [firstDay[0], ...later]);
});
