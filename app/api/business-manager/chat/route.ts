import { canManageStudioSettings } from '@/packages/auth/settings-policy';
import { loadOnboardingReadiness } from '@/packages/onboarding/readiness.server';
import { setupGuidance } from '@/packages/onboarding/setup-guidance';
import { identity, protectedRoute } from '@/packages/auth/server';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db, pool } from '@db/index';
import { appointments, artists, clients, organizations, services } from '@db/schema';
import { generateText } from 'ai';
import { configuredLanguageModel } from '@/packages/ai/src/model-config';
import { localDateString, localDateTimeToUtc, addLocalDays } from '@/packages/scheduling/square/time';
import { z } from 'zod';

async function handlePOST(request: NextRequest) {
  try {
    const user = await identity(request);
    if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

    const body = await request.json();
    const parsed = z.object({ message: z.string().trim().min(1).max(1000) }).safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Enter a question of up to 1000 characters.' }, { status: 400 });
    const { message } = parsed.data;

    if (/^(?:please )?(?:walk me through (?:the )?setup|help me (?:with setup|set up)|(?:my )?setup(?: progress| status)?|what(?:['’]s| is) next (?:in|for) setup)[?.!]*$/i.test(message)) {
      if (!canManageStudioSettings(user.role)) {
        return NextResponse.json({ error: 'Studio settings access required.' }, { status: 403 });
      }
      const readiness = await loadOnboardingReadiness(user.organization_id).catch(() => null);
      return NextResponse.json(setupGuidance(readiness?.steps));
    }

    if (/^(?:what are (?:my |the )?|show (?:me )?(?:my |the )?)?unpaid invoices[?.!]*$/i.test(message)) {
      const result = await pool.query<{ client_name: string; total_cents: number; total_count: string }>(
        `SELECT i.client_name, i.total_cents, count(*) OVER() AS total_count
         FROM studio_invoices i
         JOIN artists a ON a.id=i.artist_id AND a.organization_id=i.organization_id
         WHERE i.organization_id=$1 AND i.status='OPEN' AND ($2::boolean OR a.user_id=$3)
         ORDER BY i.created_at DESC, i.id DESC LIMIT 10`,
        [user.organization_id, user.role === 'OWNER', user.id],
      );
      const count = Number(result.rows[0]?.total_count ?? 0);
      const invoices = result.rows.map(row =>
        `• ${row.client_name}: ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(row.total_cents / 100)} original amount`
      ).join('\n');
      const reply = count
        ? `${count} ${count === 1 ? 'invoice is' : 'invoices are'} recorded as open in Maia.${count > result.rows.length ? ` Showing the ${result.rows.length} most recent.` : ''}\n${invoices}\n\nAmounts are original invoice totals, not necessarily balances due. Refresh payment status on the Invoices page to check the payment provider for updates.`
        : 'No invoices are currently recorded as open in Maia. Refresh payment status on the Invoices page to check the payment provider for updates.';
      return NextResponse.json({ reply });
    }

    // Get the user's organization
    const [org] = await db
      .select({ id: organizations.id, name: organizations.name, timezone: organizations.timezone })
      .from(organizations)
      .where(eq(organizations.id, user.organization_id))
      .limit(1);

    if (!org) return NextResponse.json({ error: 'Organization not found.' }, { status: 404 });

    // Get available artists for this user
    const availableArtists = await db
      .select({ id: artists.id, displayName: artists.displayName })
      .from(artists)
      .where(
        and(
          eq(artists.organizationId, org.id),
          user.role === 'OWNER' ? undefined : eq(artists.userId, user.id)
        )
      );

    const weekly = /^this week['’]s bookings[?.!]*$/i.test(message);
    const monthly = /^monthly revenue[?.!]*$/i.test(message);
    if (availableArtists.length === 0) {
      if (weekly || monthly) return NextResponse.json({ reply: 'No artist profiles are available for your account yet.' });
      return NextResponse.json({ error: 'No artists configured.' }, { status: 404 });
    }

    const artistIds = availableArtists.map(a => a.id);

    // Gather business data for context
    let businessContext = '';

    // Get this week's bookings
    const now = new Date();
    const timezone = org.timezone || 'UTC';
    const localToday = localDateString(now, timezone);
    const localWeekday = new Date(`${localToday}T12:00:00Z`).getUTCDay();
    const midnight = localDateTimeToUtc(`${localToday}T00:00:00`, timezone);
    const weekStart = addLocalDays(midnight, -((localWeekday + 6) % 7), timezone);
    const weekEnd = addLocalDays(weekStart, 7, timezone);
    const dateTime = (value: Date) => value.toLocaleString('en-US', { timeZone: timezone, dateStyle: 'full', timeStyle: 'short' });
    businessContext += `Current studio date and time: ${dateTime(now)} (${timezone}).`;

    if (!weekly && !monthly) try {
      const upcoming = await db.select({
        startsAt: appointments.startsAt,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        serviceName: services.name,
      }).from(appointments)
        .innerJoin(clients, and(eq(appointments.clientId, clients.id), eq(appointments.organizationId, clients.organizationId)))
        .leftJoin(services, and(eq(appointments.serviceId, services.id), eq(appointments.organizationId, services.organizationId)))
        .where(and(
          eq(appointments.organizationId, org.id),
          inArray(appointments.artistId, artistIds),
          eq(appointments.status, 'CONFIRMED'),
          gte(appointments.startsAt, now),
        ))
        .orderBy(appointments.startsAt, appointments.id)
        .limit(11);
      businessContext += `\n\nUpcoming confirmed appointments (next ${Math.min(upcoming.length, 10)}${upcoming.length > 10 ? ', more exist' : ''}):`;
      if (!upcoming.length) businessContext += ' None scheduled.';
      for (const booking of upcoming.slice(0, 10)) {
        const name = [booking.clientFirstName, booking.clientLastName].filter(Boolean).join(' ');
        businessContext += `\n- ${name} — ${booking.serviceName || 'Service'} — ${dateTime(booking.startsAt)}`;
      }
    } catch {
      businessContext += '\n\nUpcoming confirmed appointments: Unable to load.';
    }

    if (!monthly) try {
      const thisWeekBookings = await db
        .select({
          id: appointments.id,
          startsAt: appointments.startsAt,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          serviceName: services.name,
          status: appointments.status,
        })
        .from(appointments)
        .innerJoin(clients, and(eq(appointments.clientId, clients.id), eq(appointments.organizationId, clients.organizationId)))
        .leftJoin(services, and(eq(appointments.serviceId, services.id), eq(appointments.organizationId, services.organizationId)))
        .where(
          and(
            eq(appointments.organizationId, org.id),
            inArray(appointments.artistId, artistIds),
            gte(appointments.startsAt, weekStart),
            lt(appointments.startsAt, weekEnd)
          )
        )
        .orderBy(appointments.startsAt, appointments.id);

      const sunday = addLocalDays(weekStart, 6, timezone);
      const range = `${localDateString(weekStart, timezone)} through ${localDateString(sunday, timezone)} (${timezone})`;
      const lines = thisWeekBookings.map(b => {
        const name = [b.clientFirstName, b.clientLastName].filter(Boolean).join(' ');
        return `• ${dateTime(b.startsAt)} — ${name} — ${b.serviceName || 'Service'} (${b.status}; ${b.startsAt < now ? 'past' : 'upcoming'})`;
      });
      const reply = `This week's bookings · ${range}\n${lines.length ? lines.join('\n') : 'No appointments scheduled.'}`;
      if (weekly) return NextResponse.json({ reply });
      businessContext += `\n\n${reply}`;
    } catch {
      if (weekly) return NextResponse.json({ reply: 'I couldn’t load this week’s bookings. Please try again.' });
      businessContext += `\n\nThis week's bookings: Unable to load.`;
    }

    // Get monthly revenue
    try {
      const [year, month] = localToday.split('-').map(Number);
      const monthStart = localDateTimeToUtc(localToday.slice(0, 7) + '-01', timezone);
      const monthEnd = localDateTimeToUtc(localDateString(new Date(Date.UTC(year, month, 1)), 'UTC'), timezone);

      const monthlyRevenue = await db
        .select({
          confirmed: sql<number>`count(*)::int`,
          unpriced: sql<number>`count(*) filter (where ${appointments.priceCents} is null)::int`,
          total: sql<string>`COALESCE(SUM(${appointments.priceCents}), 0)`,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, org.id),
            inArray(appointments.artistId, artistIds),
            gte(appointments.startsAt, monthStart),
            lt(appointments.startsAt, monthEnd),
            eq(appointments.status, 'CONFIRMED')
          )
        );

      const { confirmed, unpriced, total } = monthlyRevenue[0];
      const period = now.toLocaleDateString('en-US', { timeZone: timezone, month: 'long', year: 'numeric' });
      const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(total) / 100);
      const reply = `${period} · ${timezone}\n${confirmed} confirmed appointment${confirmed === 1 ? '' : 's'}. ` +
        (confirmed && confirmed === unpriced ? 'Booking value unavailable.' : `Confirmed booking value: ${amount}.`) +
        (unpriced ? ` ${unpriced} without a saved price.` : '') +
        '\nThis counts scheduled prices, including future bookings. Payments collected are tracked separately.';
      if (monthly) return NextResponse.json({ reply });
      businessContext += `\n\nMonthly revenue: ${reply}`;
    } catch {
      if (monthly) return NextResponse.json({ reply: 'I couldn’t load monthly revenue. Please try again.' });
      businessContext += `\n\nMonthly revenue: Unable to load.`;
    }

    businessContext += `\n\nInvoice details are not included in this response. For open invoices, ask "Unpaid invoices" or open the Invoices page.`;

    // Generate response using the configured model
    const systemPrompt = `You are the Maia Receptionist, an AI assistant for tattoo and piercing studios. You help studio owners understand their business performance and guide them through setup.

You have access to the following data for ${org.name}:${businessContext}

When users ask about their business:
- Provide accurate information based on the data provided
- For upcoming appointments, use only the Upcoming confirmed appointments section. Never describe past weekly bookings as upcoming. If that section could not load, explain that upcoming appointments could not be verified. The next 10 appointments may not be the complete schedule.
- Use the studio's timezone (${org.timezone || 'UTC'}) for dates/times
- Show revenue breakdowns and invoice totals clearly
- Distinguish between paid and unpaid invoices
- When data is missing, clearly explain what's not available

The user is already signed in. Setup progress is unavailable in this context. For setup guidance, ask them to send "Walk me through setup". Never invent progress, screens or links.

Keep responses concise and professional. For complex requests, ask clarifying questions.`;

    const { text: reply } = await generateText({
      model: configuredLanguageModel(),
      system: systemPrompt,
      messages: [{ role: 'user', content: message }],
      temperature: 0.7,
      maxTokens: 500,
    });

    return NextResponse.json({ reply });
  } catch (error) {
    console.error('Maia Receptionist error:', error);
    return NextResponse.json(
      { error: 'Failed to process request.' },
      { status: 500 }
    );
  }
}

export const POST = protectedRoute(handlePOST);
