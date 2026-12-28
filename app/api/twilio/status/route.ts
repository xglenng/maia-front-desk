import {resolveArtistSmsNumber} from '@/packages/integrations/studio-sms-routing.server';
import { protectedSettingsRoute as protectedRoute, identity } from '@/packages/auth/server';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@db';
import { artists, twilioAccounts, twilioMessagingServices } from '@db/schema';

async function handleGET(req: NextRequest) {
  const url = new URL(req.url);
  const organizationId = url.searchParams.get('organizationId');
  if (!organizationId) return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
  const artistId = url.searchParams.get('artistId');
  const user=await identity(req);
  if(!user)return NextResponse.json({error:'Sign in required'},{status:401});
  const conditions=[eq(artists.organizationId,organizationId)];
  if(artistId)conditions.push(eq(artists.id,artistId));
  if(user.role==='ARTIST')conditions.push(eq(artists.userId,user.id));
  const artistsRows=await db.select({id:artists.id,displayName:artists.displayName,userId:artists.userId}).from(artists).where(and(...conditions));
  const results = [];
  for (const artist of artistsRows) {
    const resolved = await resolveArtistSmsNumber(organizationId, artist.id);
    const number = resolved && { phoneNumber: resolved.phoneNumber, sid: resolved.twilioPhoneNumberSid,
      twilioAccountId: resolved.twilioAccountId, provider: resolved.provider, active: resolved.active,
      complianceStatus: resolved.complianceStatus, lifecycleRole: resolved.lifecycleRole };
    const [service] = await db.select({ sid: twilioMessagingServices.serviceSid, status: twilioMessagingServices.status })
      .from(twilioMessagingServices).where(and(eq(twilioMessagingServices.organizationId, organizationId),
        resolved?.twilioMessagingServiceSid ? eq(twilioMessagingServices.serviceSid, resolved.twilioMessagingServiceSid) : eq(twilioMessagingServices.artistId, artist.id))).limit(1);
    const [account] = await db.select({ sid: twilioAccounts.accountSid, status: twilioAccounts.status }).from(twilioAccounts).where(and(eq(twilioAccounts.organizationId, organizationId),number?.twilioAccountId?eq(twilioAccounts.id,number.twilioAccountId):eq(twilioAccounts.artistId, artist.id))).limit(1);
    results.push({ artist: {id:artist.id,displayName:artist.displayName}, account: account ?? null, messagingService: service ?? null, phoneNumber: number ?? null, shared: Boolean(resolved && resolved.artistId !== artist.id), provisioned: Boolean(account && service && number) });
  }
  const ownArtists=artistsRows.filter(artist=>artist.userId===user.id);
  return NextResponse.json({ artists: results, defaultArtistId: ownArtists.length===1?ownArtists[0].id:null, ownArtistCount:ownArtists.length }, {headers:{"Cache-Control":"private, no-store"}});
}

export const GET = protectedRoute(handleGET, false);
