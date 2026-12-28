import {NextResponse} from 'next/server';
import {identity,protectedSettingsRoute} from '@/packages/auth/server';
import {getStudioSmsSetup} from '@/packages/compliance/studio-sms-setup.server';
import {provisionTollFreeNumber} from '@/packages/integrations/toll-free-provision.server';

export const POST = protectedSettingsRoute(async request => {
  const user = (await identity(request))!;
  if (await getStudioSmsSetup(user.organization_id)) {
    return NextResponse.json({error:'This studio is using shared texting setup. Check the studio texting status before requesting another number.'},{status:409});
  }
  return provisionTollFreeNumber(request);
}, true);
