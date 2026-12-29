import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { identity, protectedRoute } from '@/packages/auth/server';
import { db } from '@/packages/db/src';
import { organizations } from '@/packages/db/src/schema';
import { suggestedStaffTerm } from '@/packages/onboarding/industry';
import { welcomeProfile } from '@/packages/onboarding/welcome';

export const PUT = protectedRoute(async request => {
  const owner = (await identity(request))!;
  const input = welcomeProfile.safeParse(await request.json());
  if (!input.success) {
    return NextResponse.json({ error: input.error.issues[0]?.message }, { status: 400 });
  }
  const { industries, source, sourceDetail } = input.data;
  await db.update(organizations).set({
    industries,
    staffTerm: suggestedStaffTerm(industries),
    signupSource: source,
    signupSourceDetail: sourceDetail || null,
    welcomePending: false,
    updatedAt: new Date(),
  }).where(and(eq(organizations.id, owner.organization_id), eq(organizations.welcomePending, true)));
  return NextResponse.json({ saved: true });
}, true);
