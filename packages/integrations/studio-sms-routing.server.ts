import 'server-only';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, pool } from '@db';
import { artists, phoneNumbers } from '@db/schema';
import { isUsTollFreeNumber } from './phone-number-type';

export async function resolveArtistSmsNumber(organizationId: string, artistId: string) {
  const [dedicated] = await db.select().from(phoneNumbers).where(and(
    eq(phoneNumbers.organizationId, organizationId),
    eq(phoneNumbers.artistId, artistId),
    eq(phoneNumbers.isPrimary, true),
  )).limit(1);
  if (dedicated) return dedicated;

  const [shared] = await db.select().from(phoneNumbers)
    .innerJoin(artists, and(eq(artists.organizationId, phoneNumbers.organizationId), eq(artists.id, artistId), isNull(artists.deactivatedAt)))
    .where(and(
      eq(phoneNumbers.organizationId, organizationId),
      eq(phoneNumbers.provider, 'twilio'),
      eq(phoneNumbers.active, true),
      eq(phoneNumbers.complianceStatus, 'APPROVED'),
      sql`EXISTS (SELECT 1 FROM studio_sms_setups setup JOIN legal_customer_accounts binding
        ON binding.organization_id = setup.organization_id AND binding.twilio_account_id = ${phoneNumbers.twilioAccountId}
        WHERE setup.organization_id = ${phoneNumbers.organizationId} AND setup.phone_number_id = ${phoneNumbers.id} AND setup.status = 'APPROVED')`,
    )).limit(1);
  return shared && isUsTollFreeNumber(shared.phone_numbers.phoneNumber) ? shared.phone_numbers : undefined;
}

export async function isSharedSmsNumber(organizationId: string, numberId: string) {
  const result = await pool.query(
    "SELECT 1 FROM studio_sms_setups WHERE organization_id=$1 AND phone_number_id=$2 AND status='APPROVED'",
    [organizationId, numberId],
  );
  return Boolean(result.rowCount);
}

export async function sharedSmsConversationArtists(organizationId: string, clientId: string, destination: string) {
  const result = await pool.query<{artist_id: string}>(`
    SELECT DISTINCT conversation.artist_id
    FROM conversations conversation
    JOIN artists artist ON artist.id=conversation.artist_id AND artist.organization_id=conversation.organization_id
    WHERE conversation.organization_id=$1 AND conversation.client_id=$2 AND conversation.channel='SMS'
      AND conversation.status='OPEN' AND artist.deactivated_at IS NULL
      AND conversation.external_participant_id IS DISTINCT FROM 'studio-sms-review'
      AND (
        EXISTS (SELECT 1 FROM messages message WHERE message.conversation_id=conversation.id
          AND message.role='assistant' AND message.external_message_id IS NOT NULL AND message.metadata->>'studioPhone'=$3)
        OR (EXISTS (SELECT 1 FROM conversation_events event WHERE event.conversation_id=conversation.id
          AND event.organization_id=conversation.organization_id AND event.action='SHARED_SMS_ASSIGNED')
          AND EXISTS (SELECT 1 FROM messages message WHERE message.conversation_id=conversation.id AND message.metadata->>'studioPhone'=$3))
      )
    LIMIT 2
  `, [organizationId, clientId, destination]);
  return result.rows.map(row => row.artist_id);
}
