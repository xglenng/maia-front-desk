import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedSmsArtist } from '../studio-sms-routing';

test('a unique artist receives replies on the shared number', () => {
  assert.deepEqual(sharedSmsArtist(['artist', 'artist'], 'desk'), { artistId: 'artist', needsReview: false });
});

test('unknown and ambiguous senders go to the front desk for human review', () => {
  assert.deepEqual(sharedSmsArtist([], 'desk'), { artistId: 'desk', needsReview: true });
  assert.deepEqual(sharedSmsArtist(['artist-one', 'artist-two'], 'desk'), { artistId: 'desk', needsReview: true });
});
