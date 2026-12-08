import {assertSquarePaymentsEnabled,squarePaymentScopes} from '@/packages/payments/square-policy';
import { protectedSettingsRoute as protectedRoute, identity } from '@/packages/auth/server';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@db/index';
import { artists } from '@db/schema';
import { pool } from '@/packages/db/src';
import { digest, token } from '@/packages/auth/crypto';
import { squareBaseUrl, squareOAuthSession, squareReadScopes, squareRedirectUri } from '@/packages/scheduling/square/config';

async function handleGET(request: NextRequest) {
  if (request.nextUrl.searchParams.get('payments') !== '1') return NextResponse.json({ error: 'Scheduling is managed in Maia. Connect Square for payments in Settings → Payment processing.' }, { status: 410 });
  const parsed = z.object({ organizationId: z.string().uuid(), artistId: z.string().uuid() })
    .safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const applicationId = process.env.SQUARE_APPLICATION_ID;
  if (!applicationId || !process.env.SQUARE_APPLICATION_SECRET) {
    return NextResponse.json({ error: 'Square OAuth is not configured on the server.' }, { status: 503 });
  }
  const redirectUri = squareRedirectUri(request.nextUrl.origin);
  if (process.env.MAIA_STAGING_SQUARE_SANDBOX === '1' && new URL(redirectUri).protocol !== 'https:') {
    return NextResponse.json({ error: 'Square sandbox connection needs an HTTPS staging callback registered in the Square Developer Console. This local HTTP staging app cannot complete Square authorization yet.' }, { status: 503 });
  }
  const [artist] = await db.select({ id: artists.id }).from(artists).where(and(
    eq(artists.id, parsed.data.artistId),
    eq(artists.organizationId, parsed.data.organizationId),
  )).limit(1);
  if (!artist) return NextResponse.json({ error: 'Artist not found.' }, { status: 404 });

  const user = await identity(request);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const paymentUpgrade=request.nextUrl.searchParams.get('payments')==='1';
  if(paymentUpgrade){
    if(user.role!=='OWNER')return NextResponse.json({error:'Only the studio owner may authorize Square payments.'},{status:403});
    try{assertSquarePaymentsEnabled();}catch{return NextResponse.json({error:'Square payment authorization is sandbox-only.'},{status:503});}
  }
  const state = token();
  await pool.query(
    "INSERT INTO auth_oauth_states (token_hash, user_id, organization_id, artist_id, expires_at) VALUES ($1, $2, $3, $4, now() + interval '10 minutes')",
    [digest(paymentUpgrade?'square-payments:'+state:state), user.id, user.organization_id, artist.id],
  );

  const authorization = new URL(`${squareBaseUrl()}/oauth2/authorize`);
  authorization.searchParams.set('client_id', applicationId);
  authorization.searchParams.set('response_type', 'code');
  authorization.searchParams.set('scope', Array.from(new Set([...squareReadScopes,...(paymentUpgrade?squarePaymentScopes:[])])).join(' '));
  const session = squareOAuthSession();
  if (session) authorization.searchParams.set('session', session);
  authorization.searchParams.set('state', state);
  authorization.searchParams.set('redirect_uri', redirectUri);
  return NextResponse.redirect(authorization);
}

export const GET = protectedRoute(handleGET, true);
