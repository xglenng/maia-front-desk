import { and, eq, inArray, isNull } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@db/index';
import { artists, automationJobs, conversations } from '@db/schema';
import { identity, protectedRoute } from '@/packages/auth/server';
import { studioFeatures } from '@/packages/billing/features.server';
import { replyVoice, withReplyVoice } from '@/packages/studio/reply-voice';

const settingsSchema = z.object({
  organizationId: z.string().uuid(),
  mode: z.enum(['DRAFT', 'ASSISTED']),
  voice: z.enum(['First person', 'Shop assistant']),
}).strict();

function activeArtists(organizationId: string) {
  return and(eq(artists.organizationId, organizationId), isNull(artists.deactivatedAt));
}

async function getSettings(request: NextRequest) {
  const user = (await identity(request))!;
  const rows = await db.select({
    mode: artists.aiMode,
    instructions: artists.receptionistInstructions,
    supervised: artists.requiresSupervisorApproval,
  }).from(artists).where(activeArtists(user.organization_id));
  const modes = rows.filter(row => !row.supervised).map(row => row.mode === 'DRAFT' ? 'DRAFT' : 'ASSISTED');
  const voices = rows.map(row => replyVoice(row.instructions));
  return NextResponse.json({
    mode: modes.every(mode => mode === modes[0]) ? modes[0] ?? null : null,
    voice: voices.every(voice => voice === voices[0]) ? voices[0] ?? null : null,
    artistCount: rows.length,
    aiAvailable: (await studioFeatures(user.organization_id)).aiReplies,
  });
}

async function updateSettings(request: NextRequest) {
  const user = (await identity(request))!;
  const parsed = settingsSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'Choose a reply mode and voice.' }, { status: 400 });
  if (!(await studioFeatures(user.organization_id)).aiReplies) {
    return NextResponse.json({ error: 'Reply settings require Maia AI.' }, { status: 403 });
  }

  const { mode, voice } = parsed.data;
  const outcome = await db.transaction(async tx => {
    const rows = await tx.select({
      id: artists.id,
      name: artists.displayName,
      supervised: artists.requiresSupervisorApproval,
      mode: artists.aiMode,
      instructions: artists.receptionistInstructions,
    }).from(artists).where(activeArtists(user.organization_id)).orderBy(artists.id).for('update');
    if (!rows.length) return { error: 'Add an active artist before saving assistant settings.' };
    const updates = rows.map(row => ({ ...row, instructions: withReplyVoice(row.instructions, voice) }));
    const tooLong = updates.find(row => row.instructions.length > 1200);
    if (tooLong) return { error: `Shorten the additional instructions for ${tooLong.name} in Studio Configuration before applying a voice preset.` };

    for (const row of updates) {
      const nextMode = row.supervised ? 'DRAFT' : mode;
      await tx.update(artists).set({
        aiMode: nextMode,
        receptionistInstructions: row.instructions,
      }).where(and(eq(artists.organizationId, user.organization_id), eq(artists.id, row.id)));
      if (row.mode !== nextMode) {
        const inherited = tx.select({ id: conversations.id }).from(conversations).where(and(
          eq(conversations.organizationId, user.organization_id),
          eq(conversations.artistId, row.id),
          isNull(conversations.aiReplyMode),
        ));
        await tx.update(automationJobs).set({
          status: 'CANCELLED', completedAt: new Date(), lastErrorCode: 'REPLY_MODE_CHANGED',
        }).where(and(
          eq(automationJobs.organizationId, user.organization_id),
          eq(automationJobs.artistId, row.id),
          eq(automationJobs.type, 'AI_RESPONSE'),
          inArray(automationJobs.status, ['PENDING', 'RETRY', 'PROCESSING']),
          inArray(automationJobs.conversationId, inherited),
        ));
      }
    }
    return { ok: true };
  });
  return NextResponse.json(outcome, { status: 'error' in outcome ? 409 : 200 });
}

export const GET = protectedRoute(getSettings, true);
export const PUT = protectedRoute(updateSettings, true);
