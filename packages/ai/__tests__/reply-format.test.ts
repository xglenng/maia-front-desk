import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateBeforeAvailability, plainArtistReply, selectsOfferedTime } from '../src/reply-format';
test('Client replies use plain text and omit the artist suffix', () => {
  assert.equal(plainArtistReply('Available dates with Val:\nThe price is **$200.00**.', 'Val'), 'Available dates:\nThe price is $200.00.');
});
test('approved estimate precedes availability without changing returned slots or asking acceptance twice', () => {
  const availability = 'Here are my available dates: Oct 16 at 9:00 AM or noon. Which works for you?';
  const result = estimateBeforeAvailability(availability, 50000);
  assert.equal(result, `The estimate is $500.00.\n\n${availability}`);
  assert.equal(estimateBeforeAvailability(result, 50000), result);
  assert.match(estimateBeforeAvailability(availability, 12550), /^The estimate is \$125\.50\./);
});
test('An explicit offered time selection continues booking, availability inquiries do not', () => {
  assert.equal(selectsOfferedTime('I can do 9:00 on the 13th'), true);
  assert.equal(selectsOfferedTime('What dates are available?'), false);
});

test('internal human reply labels never appear in client-facing reply formatting', async () => {
 const {stripInternalReplyLabel}=await import('../src/reply-format');
 assert.equal(plainArtistReply('[Human artist reply] I’ll get back to you with a price.', 'Val'),'I’ll get back to you with a price.');
 assert.equal(stripInternalReplyLabel(' **[Human artist reply]**: Hello'),'Hello');
 assert.equal(stripInternalReplyLabel('[Human artist reply] [Human artist reply] Hello'),'Hello');
 assert.equal(stripInternalReplyLabel('The client mentioned [Human artist reply] in a question.'),'The client mentioned [Human artist reply] in a question.');
 assert.equal(stripInternalReplyLabel('[Human artist reply]'),'');
});
test('estimate replies use saved amounts and duration without claiming a booking', async () => {
 const {approvedEstimateReply}=await import('../src/reply-format');
 assert.equal(approvedEstimateReply('Small Tattoo',12500,90),'The estimate for Small Tattoo is $125.00, with an estimated duration of 90 minutes.');
 assert.throws(()=>approvedEstimateReply('Tattoo',NaN,90));
 assert.throws(()=>approvedEstimateReply('Tattoo',12500,0));
});

test('prepared estimate replies use natural wording without requiring a scripted acceptance phrase', async () => {
 const {preparedEstimateReply}=await import('../src/reply-format');
 assert.equal(preparedEstimateReply('Small Tattoo',12500,90),'The estimate for Small Tattoo is $125.00, with an estimated duration of 90 minutes. If you would like to proceed, I’ll share available dates.');
 assert.doesNotMatch(preparedEstimateReply('Small Tattoo',12500,90),/Please reply|I accept the estimate/);
});
