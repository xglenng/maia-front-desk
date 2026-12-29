import {NextRequest,NextResponse} from 'next/server';
import {identity,protectedRoute} from '@/packages/auth/server';
import {getStudioSmsSetup,loadReservedStudioDetails,managedCustomerType,processStudioSmsSetups,queueStudioNumberReservation,queueStudioSmsSetup} from '@/packages/compliance/studio-sms-setup.server';
import {processTollFreeVerification} from '@/packages/compliance/toll-free-verification.server';
import {tollFreeFields, tollFreeInput} from '@/packages/compliance/toll-free-input';
import {z} from 'zod';
import {supplementalVerificationDetails,tollFreeReservation} from '@/packages/compliance/toll-free-reservation';
import {loadStudioSmsPrefill,readSavedStudioEin} from '@/packages/compliance/studio-sms-prefill.server';

const enqueue = z.object({
  organizationId:z.string().uuid(), artistId:z.string().uuid(), action:z.literal('QUEUE_SHARED'),
  details:tollFreeFields, confirmed:z.literal(true), customerType:managedCustomerType.optional(),
}).strict();

const reserve = z.object({
 organizationId:z.string().uuid(), artistId:z.string().uuid(), action:z.literal('RESERVE_NUMBER'),
 details:tollFreeReservation, confirmed:z.literal(true),
 autoSubmitVolume:tollFreeFields.shape.MessageVolume.optional(),
 supplementalDetails:supplementalVerificationDetails.optional(),
}).strict();

export const GET = protectedRoute(async request => {
  const user = (await identity(request))!;
  const artistId = request.nextUrl.searchParams.get('artistId');
  const payload = artistId
    ? await loadStudioSmsPrefill(user.organization_id, artistId)
    : await getStudioSmsSetup(user.organization_id);
  if (artistId && payload && 'fields' in payload) {
    const saved = await loadReservedStudioDetails(user.organization_id, artistId);
    if (saved) Object.assign(payload.fields, saved);
  }
  return NextResponse.json(payload, {headers:{'Cache-Control':'private, no-store'}});
}, true);

export const POST = protectedRoute(async (request: NextRequest) => {
  const body = await request.clone().json();
  if (body?.action === 'RESERVE_NUMBER') {
    const command = reserve.safeParse(body);
    if (!command.success) return NextResponse.json({error:command.error.issues[0]?.message || 'Confirm the business details.'},{status:400});
    const owner = (await identity(request))!;
    try {
      const status = await queueStudioNumberReservation({...command.data,ownerId:owner.id});
      if (status === 'QUEUED') {
        await processStudioSmsSetups(owner.organization_id).catch(() => {});
        const assigned = await getStudioSmsSetup(owner.organization_id);
        if (assigned?.status === 'QUEUED' && assigned.phone_number) {
          await processStudioSmsSetups(owner.organization_id).catch(() => {});
        }
      }
      const setup = await getStudioSmsSetup(owner.organization_id);
      return NextResponse.json({setup}, {status:setup?.phone_number ? 200 : 202});
    } catch (error) {
      return NextResponse.json({error:error instanceof Error ? error.message : 'Unable to request a number.'},{status:409});
    }
  }
  if(body?.action !== 'QUEUE_SHARED'){
    if(body?.action==='SET_UP' && await getStudioSmsSetup(body.organizationId)){
      return NextResponse.json({error:'This studio already has a shared texting setup request.'},{status:409});
    }
    return processTollFreeVerification(request);
  }
  const command = enqueue.safeParse(body);
  if(!command.success)return NextResponse.json({error:command.error.issues[0]?.message||'Confirm the texting setup details.'},{status:400});
  const user = (await identity(request))!;
  try{
    const soleProprietor = command.data.details.BusinessType === 'SOLE_PROPRIETOR';
    const BusinessRegistrationNumber = command.data.details.BusinessRegistrationNumber ?? (soleProprietor ? undefined : await readSavedStudioEin(user.organization_id));
    const details = tollFreeInput.safeParse({
      ...command.data.details, BusinessRegistrationNumber,
      BusinessRegistrationAuthority: BusinessRegistrationNumber ? 'EIN' : undefined,
      BusinessRegistrationCountry: BusinessRegistrationNumber ? 'US' : undefined,
    });
    if(!details.success)return NextResponse.json({error:details.error.issues[0]?.message || 'Check the verification details.'},{status:400});
    const status = await queueStudioSmsSetup({...command.data,details:details.data,ownerId:user.id});
    // The same atomic claim is used by the scheduled worker if it gets here first.
    if (status === 'QUEUED') {
      await processStudioSmsSetups(user.organization_id).catch(() => {});
    }
    const setup = await getStudioSmsSetup(user.organization_id);
    return NextResponse.json({setup},{status:setup?.phone_number ? 200 : 202});
  }catch(error){
    return NextResponse.json({error:error instanceof Error?error.message:'Unable to queue studio texting setup.'},{status:409});
  }
}, true);
