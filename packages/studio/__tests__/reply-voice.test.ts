import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replyVoice, withReplyVoice } from '../reply-voice';

test('voice presets preserve instructions and replace the earlier preset without duplication', () => {
  const existing = 'Keep booking questions short.';
  const owner = withReplyVoice(existing, 'First person');
  assert.equal(replyVoice(owner), 'First person');
  const assistant = withReplyVoice(owner, 'Shop assistant');
  assert.equal(assistant, withReplyVoice(existing, 'Shop assistant'));
  assert.equal(assistant, withReplyVoice(assistant, 'Shop assistant'));
  assert.equal(replyVoice(assistant), 'Shop assistant');
  assert.equal(replyVoice(existing), undefined);
});
