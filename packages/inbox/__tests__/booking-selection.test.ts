import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationBookingSuggestion } from '../booking-selection-policy';
const zone = 'America/Denver';
const now = new Date('2026-12-09T17:05:00Z');
const offer = { id: 'offer', senderType: 'ARTIST', content: 'The 12:00 PM slot today is available! Would you like to book that time for your butterfly tattoo?', createdAt: '2026-12-09T17:03:00Z' };
const client = { id: 'client', senderType: 'CLIENT', content: "Yes I'll take it.", createdAt: '2026-12-09T17:04:00Z' };
test('the reported selection prefills noon in the studio timezone, anchored to the offer timestamp', () => {
  assert.deepEqual(conversationBookingSuggestion([offer,client],zone,now), { localStart: '2026-12-09T12:00', sourceMessageId: 'client', evidenceMessageId: 'offer' });
});
test('relative dates use the sent message day, not the current browser day', () => {
  assert.equal(conversationBookingSuggestion([{...offer,content:'Can you do tomorrow at 12 PM?'},client],zone,new Date('2026-12-10T15:00:00Z'))?.localStart,'2026-12-10T12:00');
  assert.equal(conversationBookingSuggestion([offer,client],zone,new Date('2026-12-10T15:00:00Z')),null);
});
test('explicit dates, weekdays and 24-hour times can be reviewed', () => {
  for (const [content,expected] of [['Thursday at 1 PM works for me.','2026-12-10T13:00'],['Book December 10, 2026 at 1:30 PM.','2026-12-10T13:30'],['Book 2026-12-10 at 14:00.','2026-12-10T14:00']]) {
    assert.equal(conversationBookingSuggestion([{...offer,content:'Which date works for you?'},{...client,content}],zone,now)?.localStart,expected);
  }
});
test('multiple offers, missing AM/PM, unclear dates, conditions and contradictions remain blank', () => {
  for (const content of ['Today at 12:00 or 1:00?', 'Today at 12 PM or 1 PM?', 'At 12 PM?', 'Next Thursday at 12 PM?', 'Wednesday, December 10 at 12 PM?', 'February 30, 2027 at 12 PM?', 'Today at 12 PM is not available.']) {
    assert.equal(conversationBookingSuggestion([{...offer,content},client],zone,now),null,content);
  }
  for (const content of ['Is noon still available?', "I'll take it if it costs less", 'No thanks', 'Book Thursday at 1 PM instead.', 'Book today at 1 PM.']) {
    assert.equal(conversationBookingSuggestion([offer,{...client,content}],zone,now),null,content);
  }
});
test('an intervening message or revised estimate prevents reusing an old selection', () => {
  assert.equal(conversationBookingSuggestion([offer,{...offer,id:'question',content:'Do you want color?'},client],zone,now),null);
  assert.equal(conversationBookingSuggestion([offer,client],zone,now,'2026-12-09T17:03:30Z'),null);
  assert.equal(conversationBookingSuggestion([offer,client,{...offer,id:'answered',content:'Thanks.'}],zone,now),null);
});
test('nonexistent and repeated daylight-saving clock times are left for manual review', () => {
  const before = new Date('2026-01-01T00:00:00Z');
  for (const content of ['March 8, 2026 at 2:30 AM?', 'November 1, 2026 at 1:30 AM?']) {
    assert.equal(conversationBookingSuggestion([{...offer,content},client],zone,before),null);
  }
});

test('weekday selection resolves uniquely against offered dates without repeating estimate acceptance', () => {
  const offered = { ...offer, content: 'Here are my available dates:\n• Wed, Dec 16, 12:00 PM MST\n• Fri, Dec 18, 10:00 AM MST\n• Wed, Dec 23, 12:00 PM MST\nWhich time works for you?', createdAt: '2026-12-13T23:02:00Z' };
  const reply = { ...client, content: 'Friday at 10:00 works.', createdAt: '2026-12-13T23:03:00Z' };
  const current = new Date('2026-12-13T23:03:30Z');
  assert.equal(conversationBookingSuggestion([offered,reply],zone,current)?.localStart,'2026-12-18T10:00');
  for (const content of ['Friday at 10:00 works if cheaper.', 'Does Friday at 10:00 work?', 'Friday at 11:00 works.', 'Wednesday at 12:00 works.']) {
    assert.equal(conversationBookingSuggestion([offered,{...reply,content}],zone,current),null,content);
  }
});
