import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarBlock, calendarNowMarker } from '../calendar-layout';
test('Denver 2–5 PM tattoo occupies its actual three-hour block', () => {
  assert.deepEqual(calendarBlock('2026-10-12T20:00:00Z', '2026-10-12T23:00:00Z', 'America/Denver'), { top: 300, height: 180 });
});
test('A 9 AM half-hour piercing is independent of appointment order', () => {
  assert.deepEqual(calendarBlock('2026-10-12T15:00:00Z', '2026-10-12T15:30:00Z', 'America/Denver'), { top: 0, height: 30 });
});

test('Current time marker uses studio time and only a visible current date', () => {
  const now = new Date('2026-12-13T21:28:00Z');
  assert.deepEqual(calendarNowMarker(now, 'America/Denver', ['2026-12-13'], 9, 18), { day: '2026-12-13', top: 393.59999999999997, label: '2:28 PM' });
  assert.equal(calendarNowMarker(now, 'America/Denver', ['2026-12-14'], 9, 18), null);
  assert.equal(calendarNowMarker(now, 'America/Denver', ['2026-12-13'], 15, 18), null);
});
test('Current time marker handles midnight and daylight saving time', () => {
  assert.equal(calendarNowMarker(new Date('2026-12-14T07:00:00Z'), 'America/Denver', ['2026-12-14'], 0, 24)?.top, 0);
  assert.equal(calendarNowMarker(new Date('2026-07-13T20:00:00Z'), 'America/Denver', ['2026-07-13'], 9, 18)?.label, '2:00 PM');
  assert.equal(calendarNowMarker(new Date('2026-12-14T01:00:00Z'), 'America/Denver', ['2026-12-13'], 9, 18), null);
});
