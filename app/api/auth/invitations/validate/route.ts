import { NextRequest, NextResponse } from 'next/server';
import { digest } from '@/packages/auth/crypto';
import { sameOrigin } from '@/packages/auth/server';
import { staffInviteTokenSchema } from '@/packages/auth/staff-invitations';
import { pool } from '@/packages/db/src';

const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers });
  }

  const body = await request.json().catch(() => null);
  const token = staffInviteTokenSchema.safeParse(body?.token);
  if (!token.success) return NextResponse.json({ valid: false }, { headers });

  try {
    const result = await pool.query(
      `SELECT 1
       FROM staff_invitations i
       JOIN artists a ON a.id = i.artist_id AND a.organization_id = i.organization_id
       WHERE i.token_hash = $1 AND i.expires_at > now()
         AND i.revoked_at IS NULL AND i.accepted_at IS NULL
         AND a.deactivated_at IS NULL AND a.user_id IS NULL`,
      [digest(token.data)],
    );
    return NextResponse.json({ valid: Boolean(result.rowCount) }, { headers });
  } catch {
    return NextResponse.json({ error: 'Unable to check this invitation.' }, { status: 503, headers });
  }
}
