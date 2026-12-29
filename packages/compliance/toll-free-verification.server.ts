import 'server-only';
import {provisionTollFreeNumber} from '@/packages/integrations/toll-free-provision.server';
import {NextResponse} from 'next/server';
import {and,eq,sql} from 'drizzle-orm';
import {z} from 'zod';
import {db,pool} from '@/packages/db/src';
import {phoneNumbers,twilioAccounts,twilioMessagingServices,complianceEvents,legalCustomers} from '@/packages/db/src/schema';
import {resolveLegalCustomerAccount} from '@/packages/compliance/legal-customer.server';
import {tollFreeInput} from '@/packages/compliance/toll-free-input';
import {decryptSecret} from '@/packages/integrations/twilio';
import {isUsTollFreeNumber,tollFreeApproval} from '@/packages/integrations/phone-number-type';
import {listTollFreeVerifications,createTollFreeVerification,getIncomingPhoneNumber,listMessagingServicePhoneNumbers} from '@/packages/integrations/twilio-compliance';
const command=z.object({organizationId:z.string().uuid(),artistId:z.string().uuid(),action:z.enum(['SUBMIT','SYNC','SET_UP']),details:tollFreeInput.optional(),confirmed:z.boolean().optional()}).strict();
export async function processTollFreeVerification(req:Request, expectedNumberId?:string){
 const input=command.safeParse(await req.json());if(!input.success)return NextResponse.json({error:input.error.issues[0]?.message||'Check verification details.'},{status:400});
 const {organizationId,artistId,action}=input.data;
 if(action==='SET_UP'){
  const {details,confirmed}=input.data;
  if(!details||!confirmed)return NextResponse.json({error:'Confirm the business details, SMS consent evidence, and number request first.'},{status:400});
  if(process.env.TWILIO_PROVISION_MODE==='mock'||process.env.TWILIO_COMPLIANCE_MODE==='mock')return NextResponse.json({error:'Live texting setup is unavailable in test mode.'},{status:409});
  const binding=await resolveLegalCustomerAccount(organizationId);
  const [business]=await db.select({legalName:legalCustomers.legalName}).from(legalCustomers).where(and(eq(legalCustomers.id,binding.legalCustomerId),eq(legalCustomers.organizationId,organizationId))).limit(1);
  if(!business||business.legalName.trim().toLowerCase()!==details.BusinessName.trim().toLowerCase())return NextResponse.json({error:'Use the legal business name from Business setup.'},{status:400});
  const [primary]=await db.select().from(phoneNumbers).where(and(eq(phoneNumbers.organizationId,organizationId),eq(phoneNumbers.artistId,artistId),eq(phoneNumbers.isPrimary,true))).limit(1);
  if(primary&&(primary.provider!=='twilio'||primary.twilioAccountId!==binding.accountId||!isUsTollFreeNumber(primary.phoneNumber)))return NextResponse.json({error:'This artist already has a different primary number. Review it in Phone setup.'},{status:409});
  const response=await provisionTollFreeNumber(new Request(new URL('/api/twilio/provision',req.url),{
   method:'POST',body:JSON.stringify({organizationId,artistId,numberType:'TOLL_FREE'})
  }));
  if(!response.ok)return response;
 }
 const lock=await pool.connect();
 try{
  await lock.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[`toll-free:${organizationId}:${artistId}`]);
  if(process.env.TWILIO_PROVISION_MODE==='mock'||process.env.TWILIO_COMPLIANCE_MODE==='mock')throw Error('Live toll-free verification is unavailable in test mode.');
  const binding=await resolveLegalCustomerAccount(organizationId);
  const [number]=await db.select().from(phoneNumbers).where(and(eq(phoneNumbers.organizationId,organizationId),eq(phoneNumbers.artistId,artistId),eq(phoneNumbers.isPrimary,true),eq(phoneNumbers.provider,'twilio'))).limit(1);
  if(!number||!isUsTollFreeNumber(number.phoneNumber)||!number.twilioPhoneNumberSid)return NextResponse.json({error:'A primary toll-free number is required.'},{status:409});
  if(expectedNumberId && number.id!==expectedNumberId)throw Error('The assigned toll-free number changed.');
  const [account]=await db.select().from(twilioAccounts).where(and(eq(twilioAccounts.id,binding.accountId),eq(twilioAccounts.organizationId,organizationId),eq(twilioAccounts.status,'ACTIVE'))).limit(1);
  if(!account||account.id!==number.twilioAccountId)throw Error('Number does not belong to the reviewed business account.');
  const [service]=await db.select().from(twilioMessagingServices).where(and(eq(twilioMessagingServices.organizationId,organizationId),eq(twilioMessagingServices.artistId,artistId),eq(twilioMessagingServices.twilioAccountId,account.id),eq(twilioMessagingServices.serviceSid,number.twilioMessagingServiceSid||''),eq(twilioMessagingServices.status,'ACTIVE'))).limit(1);
  if(!service)throw Error('Artist Messaging Service is not configured.');
  const credentials={accountSid:account.accountSid,authToken:decryptSecret(account.authTokenEncrypted)};
  const remoteNumber=await getIncomingPhoneNumber(credentials,number.twilioPhoneNumberSid);
  if(remoteNumber.sid!==number.twilioPhoneNumberSid||remoteNumber.account_sid!==account.accountSid||remoteNumber.phone_number!==number.phoneNumber)throw Error('Twilio number ownership mismatch.');
  const senders=await listMessagingServicePhoneNumbers(credentials,service.serviceSid);
  if(!senders.phone_numbers?.some(sender=>sender.sid===number.twilioPhoneNumberSid||sender.phone_number_sid===number.twilioPhoneNumberSid))throw Error('Number is not in its artist Messaging Service.');
  const list=await listTollFreeVerifications(credentials,number.twilioPhoneNumberSid);
  if(!Array.isArray(list.verifications)||list.meta?.next_page_url)throw Error('Verification records require review.');
  if(list.verifications.some(row=>row.account_sid!==account.accountSid||row.tollfree_phone_number_sid!==number.twilioPhoneNumberSid)||list.verifications.length>1)throw Error('Verification ownership or duplicate records require review.');
  let verification=list.verifications[0];
  if(action!=='SYNC'&&!verification){
   if(!input.data.details||!input.data.confirmed)return NextResponse.json({error:'Complete the business details and confirm the consent evidence is accurate.'},{status:400});
   const [business]=await db.select({legalName:legalCustomers.legalName}).from(legalCustomers).where(and(eq(legalCustomers.id,binding.legalCustomerId),eq(legalCustomers.organizationId,organizationId))).limit(1);
   if(!business||business.legalName.trim().toLowerCase()!==input.data.details.BusinessName.trim().toLowerCase())throw Error('Use the legal business name from Business setup.');
   const [prior]=await db.select({id:complianceEvents.id}).from(complianceEvents).where(and(eq(complianceEvents.organizationId,organizationId),eq(complianceEvents.phase,'TOLL_FREE'),eq(complianceEvents.action,'SUBMIT_INTENT'),sql`${complianceEvents.details}->>'phoneNumberId' = ${number.id}`)).limit(1);
   if(prior)throw Error('A previous submission needs reconciliation. Sync status or contact support before submitting again.');
   await db.insert(complianceEvents).values({organizationId,phase:'TOLL_FREE',action:'SUBMIT_INTENT',status:'PENDING',details:{artistId,phoneNumberId:number.id}});
   const {BusinessRegistrationNumber, BusinessRegistrationAuthority, BusinessRegistrationCountry, ...details} = input.data.details;
   verification=await createTollFreeVerification(credentials,{
    ...details,
    ...(BusinessRegistrationNumber && BusinessRegistrationAuthority && BusinessRegistrationCountry
      ? {BusinessRegistrationNumber, BusinessRegistrationAuthority, BusinessRegistrationCountry} : {}),
    TollfreePhoneNumberSid:number.twilioPhoneNumberSid,ExternalReferenceId:number.id,
   });
   if(verification.account_sid!==account.accountSid||verification.tollfree_phone_number_sid!==number.twilioPhoneNumberSid)throw Error('Verification response ownership mismatch.');
  }
  const state=tollFreeApproval(verification?.status);
  await db.update(phoneNumbers).set({...state,updatedAt:new Date()}).where(and(eq(phoneNumbers.id,number.id),eq(phoneNumbers.organizationId,organizationId),eq(phoneNumbers.artistId,artistId)));
  if(verification){
   const setupStatus=state.active?'APPROVED':state.complianceStatus==='TOLL_FREE_PENDING'?'PENDING_REVIEW':'ACTION_REQUIRED';
   await lock.query(`
    UPDATE studio_sms_setups SET status=$4, details_encrypted=NULL,
      next_check_at=now()+interval '5 minutes',updated_at=now()
    WHERE organization_id=$1 AND artist_id=$2 AND phone_number_id=$3
      AND status IN ('NUMBER_ASSIGNED','ACTION_REQUIRED','PENDING_REVIEW','APPROVED')
   `,[organizationId,artistId,number.id,setupStatus]);
  }
  await db.insert(complianceEvents).values({organizationId,phase:'TOLL_FREE',action:'SYNC',status:state.complianceStatus,providerSid:verification?.sid,details:{artistId,phoneNumberId:number.id}});
  return NextResponse.json({phoneNumber:number.phoneNumber,status:state.complianceStatus,active:state.active,message:state.active?'Toll-free verification approved. SMS consent is still required.':state.complianceStatus==='TOLL_FREE_REJECTED'?'Twilio rejected this verification. Review it in Twilio Console before resubmitting.':verification?'Toll-free verification is under review. Texting remains off.':'Submit toll-free verification to enable texting.'},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){console.error({event:'toll_free_verification_failed',type:error instanceof Error?error.name:'Unknown'});return NextResponse.json({error:error instanceof Error?error.message:'Toll-free verification could not be completed.'},{status:409});}
 finally{try{await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[`toll-free:${organizationId}:${artistId}`]);}finally{lock.release();}}
}
