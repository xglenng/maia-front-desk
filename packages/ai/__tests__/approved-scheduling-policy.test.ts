import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedAvailabilityInput } from '../src/approved-scheduling-policy';
test('AI scheduling uses recorded quote service and preserves requested dates', () => {
  assert.deepEqual(approvedAvailabilityInput({ serviceId: 'old-tattoo', artistPreference: 'Other artist', fromDate: '2026-10-12' }, { action: 'QUOTE_AI_SCHEDULING', serviceId: 'approved-tattoo' }), { serviceId: 'approved-tattoo', artistPreference: undefined, fromDate: '2026-10-12' });
});
test('Normal inquiries keep their selection; saved estimates pin availability to their service', () => {
  const input = { serviceId: 'piercing', fromDate: '2026-10-12' };
  assert.equal(approvedAvailabilityInput(input, null), input);
  assert.deepEqual(approvedAvailabilityInput(input, { action: 'QUOTE_APPROVED', serviceId: 'tattoo' }), { ...input, serviceId: 'tattoo', artistPreference: undefined });
});

test('Quote booking success does not require a providerBookingId in the public result', async () => {
  const { isRecordedBooking } = await import('../src/approved-scheduling-policy');
  assert.equal(isRecordedBooking({ status: 'PAYMENT_PENDING', appointmentId: 'recorded-appointment', depositRequired: true }), true);
  assert.equal(isRecordedBooking({ status: 'CONFIRMED', appointmentId: 'recorded-appointment' }), true);
  assert.equal(isRecordedBooking({ status: 'SLOT_UNAVAILABLE' }), false);
  assert.equal(isRecordedBooking({ status: 'NAME_REQUIRED' }), false);
});

test('native approved quote uses the full approved duration and rejects unsafe slots', async () => {
  const { approvedQuoteWindow } = await import('../src/approved-scheduling-policy');
  const now = new Date('2026-12-08T12:00:00Z');
  const slot = approvedQuoteWindow('2026-12-09T16:00:00Z', 90, now)!;
  assert.equal(slot.endsAt.toISOString(), '2026-12-09T17:30:00.000Z');
  for (const duration of [0, -1, 1.5, 1441, NaN]) assert.equal(approvedQuoteWindow('2026-12-09T16:00:00Z', duration, now), null);
  assert.equal(approvedQuoteWindow('invalid', 90, now), null);
  assert.equal(approvedQuoteWindow('2026-12-08T12:00:00Z', 90, now), null);
});
