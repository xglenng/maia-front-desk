import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST } from '../../../app/api/auth/invitations/validate/route';
import { pool } from '../../db/src';
import { digest } from '../crypto';

test('opening an invitation checks the token hash and discloses only whether it is valid', async (t) => {
  const token = 'a'.repeat(64);
  const origin = 'https://app.maiabooking.com';
  const request = (value: string, requestOrigin = origin) => new NextRequest(
    origin + '/api/auth/invitations/validate',
    { method: 'POST', headers: { origin: requestOrigin }, body: JSON.stringify({ token: value }) },
  );
  let rowCount = 0;
  const query = t.mock.method(pool, 'query', async (sql: string, args: string[]) => {
    assert.deepEqual(args, [digest(token)]);
    assert.match(sql, /i\.revoked_at IS NULL AND i\.accepted_at IS NULL/);
    return { rowCount };
  });

  assert.equal((await POST(request(token, 'https://elsewhere.example'))).status, 403);
  assert.deepEqual(await (await POST(request('malformed'))).json(), { valid: false });
  assert.equal(query.mock.callCount(), 0);

  const unavailable = await POST(request(token));
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await unavailable.json(), { valid: false });

  rowCount = 1;
  assert.deepEqual(await (await POST(request(token))).json(), { valid: true });
});
