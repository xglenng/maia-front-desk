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

test('the observed Barbering draft loses only its intro, dividers and editing footer', async () => {
 const {stripDraftScaffolding}=await import('../src/reply-format');
 const body='Hi Maia,\n\nThank you for reaching out! We can definitely accommodate your request for a haircut with a tidy fade.\n\nHere are some available afternoon slots next week:\n\n- Dec 28, 2026, 12:00 PM to 12:45 PM MST\n- Dec 28, 2026, 12:30 PM to 1:15 PM MST\n- Dec 28, 2026, 1:00 PM to 1:45 PM MST\n\nPlease let me know which time works best for you!\n\nBest,\nGlenn Barber Shop';
 const generated=`Here’s a draft reply for your request:\n\n---\n\n${body}\n\n---\n\nLet me know if you need any changes!`;
 assert.equal(stripDraftScaffolding(generated),body);
 assert.equal(plainArtistReply(generated,'garrett'),body);
 assert.equal(stripDraftScaffolding(stripDraftScaffolding(generated)),body);
});

test('draft labels, inline intros and outer formatting are removed without changing the reply', async () => {
 const {stripDraftScaffolding}=await import('../src/reply-format');
 const body='Hi Alex,\n\nThe estimate is $125.50 for 90 minutes. Which day works for you?';
 for(const wrapped of [
  `Sure! Here's a draft response:\n\n---\n${body}\n---`,
  `### Suggested reply\n${body}`,
  `**Draft reply:** ${body}`,
  `Here’s a draft reply for your request: ${body}`,
  `Here is a suggested message you can send:\n\n\`\`\`text\n${body}\n\`\`\``,
  `Here’s a draft reply:\n“${body}”`,
  `Draft reply:\n${body}\n\nYou can edit this draft before sending.`,
  `Draft reply:\n${body}\n\nLet me know if you would like me to adjust this draft.`,
 ])assert.equal(stripDraftScaffolding(wrapped),body,wrapped);
});

test('legitimate revision offers, quotes, facts and interior draft wording are preserved', async () => {
 const {stripDraftScaffolding}=await import('../src/reply-format');
 for(const text of [
  'Let me know if you need any changes!',
  'Your tattoo draft is ready. Let me know if you need any changes!',
  'Let me know if you would like any changes to the draft.',
  'Please review this draft before your appointment.',
  'Hi Alex,\n\nLet me know if you need any changes!',
  'Here are my available dates: Oct 16 at 9:00 AM or noon. Which works for you?',
  'You asked: “Here’s a draft reply for your request:” — what did you want to change?',
  'The artist said "Please review the draft before your appointment."',
  'Hi Alex,\n\n---\nThe deposit is $20.00.\n---\n\nWhich time works for you?',
  'Please review the invoice before sending your deposit.',
 ])assert.equal(stripDraftScaffolding(text),text);
 assert.equal(stripDraftScaffolding('Draft reply:\nHi Alex,\n\nLet me know if you need any changes!'),'Hi Alex,\n\nLet me know if you need any changes!');
});

test('unambiguous draft-only editing notes are removed and scaffolding-only replies stay empty', async () => {
 const {stripDraftScaffolding}=await import('../src/reply-format');
 assert.equal(stripDraftScaffolding('Hi Alex, which day works for you?\n\nEditing note: Please review this draft before sending.'),'Hi Alex, which day works for you?');
 assert.equal(stripDraftScaffolding('Here’s a draft reply:\n---\n---\nLet me know if you need any changes!'),'');
 assert.equal(stripDraftScaffolding('Draft reply:'),'');
});
