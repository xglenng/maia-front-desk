import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateProgress, datesDraft } from '../estimate-policy';
const quote = { revisionId: 'revision-a', serviceId: 'service-a', priceCents: 12500, durationMinutes: 90 };
const sent = { id: 'estimate', senderType: 'ARTIST', role: 'assistant', content: 'Estimate details', createdAt: new Date('2026-12-08T18:00:00Z'), metadata: { estimate: quote, status: 'sent' } };
const reply = { id: 'acceptance', senderType: 'CLIENT', role: 'user', content: 'I accept the estimate', createdAt: new Date('2026-12-08T18:01:00Z'), metadata: null };
test('saved estimates, untagged replies, failed delivery and drafts cannot unlock dates', () => {
  assert.equal(estimateProgress(quote, []).status, 'UNSENT');
  assert.equal(estimateProgress(quote, [{ ...sent, metadata: {} }, reply]).status, 'UNSENT');
  for (const status of ['failed', 'undelivered', 'draft', '']) assert.equal(estimateProgress(quote, [{ ...sent, metadata: { estimate: quote, status } }, reply]).status, 'UNSENT');
  assert.equal(estimateProgress(null, [sent, reply]).status, 'UNSENT');
});
test('acceptance follows successful sending of the exact current estimate', () => {
  assert.equal(estimateProgress(quote, [sent]).status, 'AWAITING_ACCEPTANCE');
  for (const content of ['Yes', 'I accept the estimate', 'Sounds good!', 'I accept.']) assert.deepEqual(estimateProgress(quote, [sent, { ...reply, content }]), { status: 'ACCEPTED', sentMessageId: sent.id, acceptedMessageId: reply.id });
  assert.equal(estimateProgress(quote, [{ ...reply, createdAt: new Date('2026-12-08T17:59:00Z') }, sent]).status, 'AWAITING_ACCEPTANCE');
});
test('questions, conditional replies and staff messages are not client acceptance', () => {
  for (const content of ['No', 'How much?', 'Yes, but can you lower the price?', 'I accept the estimate if it is $50']) assert.equal(estimateProgress(quote, [sent, { ...reply, content }]).status, 'AWAITING_ACCEPTANCE');
  assert.equal(estimateProgress(quote, [sent, { ...reply, senderType: 'OWNER' }]).status, 'AWAITING_ACCEPTANCE');
  assert.equal(estimateProgress(quote, [sent, { ...reply, role: 'assistant' }]).status, 'AWAITING_ACCEPTANCE');
});
test('an intervening artist question makes an ambiguous yes insufficient', () => {
  const question = { ...sent, id: 'question', createdAt: new Date('2026-12-08T18:00:30Z'), content: 'Do you want color?', metadata: {} };
  assert.equal(estimateProgress(quote, [sent, question, { ...reply, content: 'Yes' }]).status, 'AWAITING_ACCEPTANCE');
});
test('changing revision, service, amount or duration invalidates previous evidence', () => {
  for (const change of [{ revisionId: 'revision-b' }, { serviceId: 'service-b' }, { priceCents: 13000 }, { durationMinutes: 120 }]) assert.equal(estimateProgress({ ...quote, ...change }, [sent, reply]).status, 'UNSENT');
  const resent = { ...sent, id: 'resent', createdAt: new Date('2026-12-08T18:02:00Z') };
  assert.equal(estimateProgress(quote, [sent, reply, resent]).status, 'AWAITING_ACCEPTANCE');
});
test('date drafts use real slots, the studio timezone, and distinct days', () => {
  const body = datesDraft([{ start: '2026-12-09T16:00:00Z' }, { start: '2026-12-09T17:00:00Z' }, { start: '2026-12-10T16:00:00Z' }], 'America/Denver');
  assert.ok(body);
  assert.match(body, /Dec 9.*9:00 AM MST/);
  assert.match(body, /Dec 10/);
  assert.equal((body.match(/•/g) || []).length, 3);
  assert.match(body, /not reserved/);
  assert.equal(datesDraft([], 'America/Denver'), null);
});

test('explicit estimate acceptance can follow clarification, and later rejection blocks dates', () => {
  const question = { ...sent, id: 'question', metadata: {}, createdAt: new Date('2026-12-08T18:00:30Z'), content: 'Any other questions?' };
  assert.equal(estimateProgress(quote, [sent, question, reply]).status, 'ACCEPTED');
  const rejection = { ...reply, id: 'rejection', content: 'No thanks', createdAt: new Date('2026-12-08T18:02:00Z') };
  assert.equal(estimateProgress(quote, [sent, reply, rejection]).status, 'AWAITING_ACCEPTANCE');
});
test('review drafts retain estimate revision metadata for stale-send protection', async () => {
  const { draftDetailsSchema, reviewableDraft } = await import('../draft-policy');
  const revisionId = '11111111-1111-4111-8111-111111111111';
  const details = draftDetailsSchema.parse({ body: 'Available dates', sourceMessageId: '22222222-2222-4222-8222-222222222222', inboundVersion: 3, status: 'PENDING', estimateRevisionId: revisionId });
  assert.equal(reviewableDraft({ id: 'draft', details }, 3, 'DRAFT')?.estimateRevisionId, revisionId);
  assert.equal(reviewableDraft({ id: 'draft', details }, 4, 'DRAFT'), null);
});

test('a direct estimate agreement followed by a timing question unlocks dates without scripted wording', () => {
  for (const content of ['That sounds good. Do you have any opening on Thursday?', 'Sounds good! Are you available Thursday?', 'Yes. What dates are available?', 'That sounds good.']) {
    assert.equal(estimateProgress(quote, [sent, { ...reply, content }]).status, 'ACCEPTED', content);
  }
  for (const content of ['Do you have any opening on Thursday?', 'That sounds good. But can you lower the price?', 'That sounds good. Can we book if it costs $50?', 'That sounds good. Can we book for only 30 minutes?', 'That sounds good. Is a cheaper price available?']) {
    assert.equal(estimateProgress(quote, [sent, { ...reply, content }]).status, 'AWAITING_ACCEPTANCE', content);
  }
  const question = { ...sent, id: 'question', createdAt: new Date('2026-12-08T18:00:30Z'), content: 'Do you want color?', metadata: {} };
  assert.equal(estimateProgress(quote, [sent, question, { ...reply, content: 'That sounds good. Do you have any opening on Thursday?' }]).status, 'AWAITING_ACCEPTANCE');
});

test('accepted saved estimates allow availability reads without granting booking authority', async () => {
  const { quoteAllowsScheduling } = await import('../quote-policy');
  assert.equal(quoteAllowsScheduling('QUOTE_APPROVED', 'AVAILABILITY'), true);
  assert.equal(quoteAllowsScheduling('QUOTE_APPROVED', 'BOOKING'), false);
  assert.equal(quoteAllowsScheduling('QUOTE_AI_SCHEDULING', 'BOOKING'), true);
  for (const action of [undefined, 'QUOTE_REQUESTED', 'QUOTE_ACCEPTED', 'QUOTE_BOOKING_LINKED']) {
    assert.equal(quoteAllowsScheduling(action, 'AVAILABILITY'), false);
    assert.equal(quoteAllowsScheduling(action, 'BOOKING'), false);
  }
});

test('natural okay-sounds-good replies accept only the exact sent estimate',()=>{
 for(const content of ['Ok sounds good','Okay, sounds good!','OK. That sounds good to me.','Ok sounds good. Do you have availability Friday?'])assert.equal(estimateProgress(quote,[sent,{...reply,content}]).status,'ACCEPTED',content);
 for(const content of ['Ok sounds good but can you lower the price','Ok sounds good if it is $50','Ok sounds good?','Ok sounds good. Can we book for only 30 minutes?'])assert.equal(estimateProgress(quote,[sent,{...reply,content}]).status,'AWAITING_ACCEPTANCE',content);
 const question={...sent,id:'question',content:'Do you want color?',metadata:{},createdAt:new Date('2026-12-08T18:00:30Z')};
 assert.equal(estimateProgress(quote,[sent,question,{...reply,content:'Ok sounds good'}]).status,'AWAITING_ACCEPTANCE');
 assert.equal(estimateProgress({...quote,revisionId:'revised'},[sent,{...reply,content:'Ok sounds good'}]).status,'UNSENT');
});

test('clear natural agreements accept the current sent estimate without accepting conditions or changed scope',()=>{
 for(const content of ['That price works for me','Perfect!','Sure','Absolutely','Looks good','Yes, please','The estimate sounds good','I agree to the estimate',"I'm happy with the price",'That’s fine','Yes, let’s do it','Perfect. Are you available Friday?'])assert.equal(estimateProgress(quote,[sent,{...reply,content}]).status,'ACCEPTED',content);
 for(const content of ['Perfect if you lower the price','Sure, but only for $100','That price works for me?','Thanks','The picture looks good','I agree to the estimate unless it takes 3 hours','Perfect. Is a cheaper price available?','Yes, but can we change the design?'])assert.equal(estimateProgress(quote,[sent,{...reply,content}]).status,'AWAITING_ACCEPTANCE',content);
 const question={...sent,id:'other-question',content:'Is that the right arm?',metadata:{},createdAt:new Date('2026-12-08T18:00:30Z')};
 assert.equal(estimateProgress(quote,[sent,question,{...reply,content:'Perfect'}]).status,'AWAITING_ACCEPTANCE');
});

test('two clear agreement sentences accept the sent estimate without accepting conditions',()=>{
 for(const content of ["Sounds good. Let's do it.",'Sounds good! Let’s do it.','Perfect. Yes please.'])assert.equal(estimateProgress(quote,[sent,{...reply,content}]).status,'ACCEPTED',content);
 for(const content of ["Sounds good. Let's do it if cheaper.",'Sounds good. But only for $20.',"Sounds good. Let's change the design."])assert.equal(estimateProgress(quote,[sent,{...reply,content}]).status,'AWAITING_ACCEPTANCE',content);
});
