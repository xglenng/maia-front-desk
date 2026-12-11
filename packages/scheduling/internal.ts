import { availabilityOptions } from './presentation';
import { and, eq, gte, lt, or, isNull } from 'drizzle-orm';
import { db } from '@db/index';
import { calendarTimeOff, appointments, availabilityRules, organizations, schedulingConnections } from '@db/schema';
import { getAvailableSlots } from '@booking/index';
import type { AvailabilityRequest, AvailabilityResult, ProviderAvailabilityInput, SchedulingProvider } from './types';

export async function getInternalAvailability(
  organizationId: string,
  artistId: string,
  input: AvailabilityRequest,
): Promise<AvailabilityResult> {
  const from = new Date(input.from);
  const to = new Date(input.to);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from) {
    return { status: 'PROVIDER_ERROR', slots: [], message: 'Availability could not be verified right now.' };
  }

  const [[organization], [connection], rules] = await Promise.all([
    db.select({ timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId)).limit(1),
    db.select({ locationTimezone: schedulingConnections.locationTimezone }).from(schedulingConnections).where(and(
      eq(schedulingConnections.organizationId, organizationId),
      eq(schedulingConnections.artistId, artistId),
    )).limit(1),
    db.select().from(availabilityRules).where(and(
      eq(availabilityRules.organizationId, organizationId),
      eq(availabilityRules.artistId, artistId),
      eq(availabilityRules.active, true),
    )),
  ]);
  // Native hours belong to the studio timezone, including after disconnecting Square.
  const timeZone = organization?.timezone || 'UTC';
  const now = input.now ?? new Date();
  const busyRows = await db.select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt }).from(appointments).where(and(
    eq(appointments.organizationId, organizationId),
    eq(appointments.artistId, artistId),
    lt(appointments.startsAt, to),
    gte(appointments.endsAt, from),
    or(
      eq(appointments.status, 'CONFIRMED'),
      eq(appointments.status, 'COMPLETED'),
      and(eq(appointments.status,'PAYMENT_PENDING'),gte(appointments.holdExpiresAt,now)),
      and(or(eq(appointments.status, 'TENTATIVE'), eq(appointments.status, 'AI_HOLD')), or(isNull(appointments.holdExpiresAt), gte(appointments.holdExpiresAt, now))),
    ),
  ));
  const timeOff=await db.select({startsAt:calendarTimeOff.startsAt,endsAt:calendarTimeOff.endsAt}).from(calendarTimeOff).where(and(eq(calendarTimeOff.organizationId,organizationId),eq(calendarTimeOff.artistId,artistId),lt(calendarTimeOff.startsAt,to),gte(calendarTimeOff.endsAt,from)));
  const options = { from, to, durationMinutes: input.durationMinutes, timeZone, now };
  const busy = [...busyRows, ...timeOff];
  let openings = getAvailableSlots(rules, busy, options);
  if (!openings.length && input.searchOffGridStarts) {
    openings = getAvailableSlots(rules, busy, { ...options, slotIntervalMinutes: 1 });
  }
  const slots = availabilityOptions(openings, slot => slot.startsAt.toISOString(), timeZone, 20)
    .map(slot => ({ start: slot.startsAt.toISOString(), end: slot.endsAt.toISOString() }));
  return slots.length ? { status: 'AVAILABLE', slots } : { status: 'NO_AVAILABILITY', slots: [] };
}

export class InternalSchedulingProvider implements SchedulingProvider {
  readonly key = 'INTERNAL';

  getAvailability(input: ProviderAvailabilityInput) {
    return getInternalAvailability(input.organizationId, input.artistId, input);
  }
}