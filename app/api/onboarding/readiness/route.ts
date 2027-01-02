import { protectedSettingsRoute as protectedRoute } from '@/packages/auth/server';
import { NextRequest, NextResponse } from 'next/server';
import { loadOnboardingReadiness } from '@/packages/onboarding/readiness.server';

async function handleGET(request: NextRequest) {
  const organizationId = request.nextUrl.searchParams.get('organizationId');
  if (!organizationId) return NextResponse.json({ error: 'organizationId is required.' }, { status: 400 });

  const readiness = await loadOnboardingReadiness(organizationId);
  if (!readiness) return NextResponse.json({ error: 'Organization not found.' }, { status: 404 });
  return NextResponse.json({ readiness });
}

export const GET = protectedRoute(handleGET, true);
