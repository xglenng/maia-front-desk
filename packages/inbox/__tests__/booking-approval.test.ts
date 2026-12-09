import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingApprovalMatches, bookingApprovalReply, bookingApprovalSchema, acceptsOfferedBooking } from '../booking-approval-policy';
test('booking approval validates a reviewed current client message and forbids caller-supplied financial terms', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const valid = { revisionId: uuid, sourceMessageId: uuid, localStart: '2035-01-09T12:00', clientAccepted: true };
  assert.equal(bookingApprovalSchema.safeParse(valid).success, true);
  for (const change of [{ clientAccepted: false }, { priceCents: 1 }, { depositCents: 0 }, { sourceMessageId: 'old' }, { localStart: 'tomorrow' }]) assert.equal(bookingApprovalSchema.safeParse({ ...valid, ...change }).success, false);
});
test('no-deposit reply is brief; deposit reply never promises confirmation or invents a payment link', () => {
  assert.equal(bookingApprovalReply(0), 'See you then.');
  assert.match(bookingApprovalReply(2500, { url: 'https://checkout.example.test/deposit' }), /\$25.00 deposit is required to confirm/);
  assert.throws(() => bookingApprovalReply(2500), /could not be prepared/);
  assert.match(bookingApprovalReply(2500, { provider: 'VENMO_MANUAL', handle: '@studio', instructions: 'Use your appointment reference.' }), /confirmed after review/);
});
test('duplicate approval must match exact revision, source and canonical appointment start', () => {
  const input = { revisionId: 'r', sourceMessageId: 'm', start: '2035-01-09T12:00:00Z' };
  const saved = { revisionId: 'r', approvalSourceMessageId: 'm', startsAt: input.start };
  assert.equal(bookingApprovalMatches(input, saved), true);
  for (const change of [{ revisionId: 'other' }, { approvalSourceMessageId: 'other' }, { startsAt: '2035-01-09T13:00:00Z' }]) assert.equal(bookingApprovalMatches(input, { ...saved, ...change }), false);
});
test('client selection acknowledgments do not become claims that a time is unavailable', () => {
  assert.equal(acceptsOfferedBooking("Yes I'll take it."), true);
  for (const text of ['Is noon available?', "Yes I'll take it if it is cheaper", 'No thanks']) assert.equal(acceptsOfferedBooking(text), false);
});
