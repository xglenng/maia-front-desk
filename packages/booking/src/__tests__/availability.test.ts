import test from 'node:test';
import assert from 'node:assert/strict';
import { getAvailableSlots } from '../availability';

const day = new Date('2026-09-14T00:00:00'); // Monday

test('generates slots inside business hours', () => {
  const slots = getAvailableSlots(
    [{ dayOfWeek: 1, startMinute: 600, endMinute: 720, active: true }],
    [],
    { from: day, to: new Date('2026-09-15T00:00:00'), durationMinutes: 60, slotIntervalMinutes: 30 },
  );
  assert.equal(slots.length, 3);
});

test('excludes overlapping appointments', () => {
  const slots = getAvailableSlots(
    [{ dayOfWeek: 1, startMinute: 600, endMinute: 720, active: true }],
    [{ startsAt: new Date('2026-09-14T10:30:00'), endsAt: new Date('2026-09-14T11:30:00') }],
    { from: day, to: new Date('2026-09-15T00:00:00'), durationMinutes: 60, slotIntervalMinutes: 30 },
  );
  assert.equal(slots.length, 0);
});

test('generates slots using the supplied organization timezone instead of server-local weekdays', () => {
  const slots = getAvailableSlots(
    [{ dayOfWeek: 1, startMinute: 600, endMinute: 720, active: true }],
    [],
    {
      from: new Date('2026-09-14T06:00:00Z'),
      to: new Date('2026-09-15T06:00:00Z'),
      durationMinutes: 60,
      slotIntervalMinutes: 30,
      timeZone: 'America/Denver',
      now: new Date('2026-09-01T00:00:00Z'),
    },
  );
  assert.deepEqual(slots.map(slot => slot.startsAt.toISOString()), [
    '2026-09-14T16:00:00.000Z',
    '2026-09-14T16:30:00.000Z',
    '2026-09-14T17:00:00.000Z',
  ]);
});

test('skips nonexistent local times during the spring DST transition', () => {
  const slots = getAvailableSlots(
    [{ dayOfWeek: 0, startMinute: 120, endMinute: 240, active: true }],
    [],
    {
      from: new Date('2026-03-08T07:00:00Z'),
      to: new Date('2026-03-09T06:00:00Z'),
      durationMinutes: 30,
      slotIntervalMinutes: 30,
      timeZone: 'America/Denver',
      now: new Date('2026-03-01T00:00:00Z'),
    },
  );
  assert.deepEqual(slots.map(slot => slot.startsAt.toISOString()), [
    '2026-03-08T09:00:00.000Z',
    '2026-03-08T09:30:00.000Z',
  ]);
});

test('timezone-aware generation excludes slots earlier than the trusted current instant', () => {
  const slots = getAvailableSlots(
    [{ dayOfWeek: 1, startMinute: 600, endMinute: 720, active: true }],
    [],
    {
      from: new Date('2026-09-14T06:00:00Z'),
      to: new Date('2026-09-15T06:00:00Z'),
      durationMinutes: 30,
      slotIntervalMinutes: 30,
      timeZone: 'America/Denver',
      now: new Date('2026-09-14T16:45:00Z'),
    },
  );
  assert.deepEqual(slots.map(slot => slot.startsAt.toISOString()), [
    '2026-09-14T17:00:00.000Z',
    '2026-09-14T17:30:00.000Z',
  ]);
});

test('Wednesday and Friday can fit a two-hour quote after an off-grid booking', () => {
  const rules = [3, 5].map(dayOfWeek => ({ dayOfWeek, startMinute: 600, endMinute: 735, active: true }));
  const busy = ['2026-12-16', '2026-12-18'].map(date => ({
    startsAt: new Date(date + 'T17:00:00Z'), endsAt: new Date(date + 'T17:15:00Z'),
  }));
  const options = {
    from: new Date('2026-12-16T00:00:00Z'), to: new Date('2026-12-19T00:00:00Z'),
    durationMinutes: 120, timeZone: 'America/Denver',
  };
  assert.deepEqual(getAvailableSlots(rules, busy, options), []);
  assert.deepEqual(getAvailableSlots(rules, busy, { ...options, slotIntervalMinutes: 1 }).map(slot => slot.startsAt.toISOString()),
    ['2026-12-16T17:15:00.000Z', '2026-12-18T17:15:00.000Z']);
});
