import {studioAccess} from '@/packages/billing/access.server';
import {NextRequest,NextResponse} from 'next/server';
import {identity,sameOrigin} from '@/packages/auth/server';
import {completeStudioEmailVerification,requestStudioEmailVerification,studioEmailStatus,verificationRateLimited,verificationAccountMismatch} from '@/packages/auth/email-verification.server';
const headers={'Cache-Control':'no-store'};
export async function GET(request:NextRequest){
 const user=await identity(request);if(!user)return NextResponse.json({error:'Sign in required'},{status:401,headers});
 try{return NextResponse.json({...await studioEmailStatus(user.organization_id),accountId:user.id,organizationId:user.organization_id,role:user.role,next:(await studioAccess(user.organization_id)).next},{headers});}catch{return NextResponse.json({error:'Verification status is unavailable.'},{status:503,headers});}
}
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return NextResponse.json({error:'Invalid request origin'},{status:403,headers});
 try{
  const body=await request.json();
  if(body?.action==='complete'){
   if(await verificationRateLimited('complete',120))return NextResponse.json({error:'Too many attempts. Try again later.'},{status:429,headers});
   const current=await identity(request);
   if(current&&typeof body.token==='string'&&await verificationAccountMismatch(body.token,{ownerId:current.id,organizationId:current.organization_id}))return NextResponse.json({error:'This verification link belongs to a different Maia account. Sign out of the current account to continue.',code:'ACCOUNT_MISMATCH'},{status:409,headers});
   if(typeof body.token!=='string'||!await completeStudioEmailVerification(body.token,current?{ownerId:current.id,organizationId:current.organization_id}:undefined))return NextResponse.json({error:'This link is invalid or expired. Request a new verification email.'},{status:400,headers});
   return NextResponse.json({verified:true,required:true,organizationId:current?.organization_id,role:current?.role,next:current?(await studioAccess(current.organization_id)).next:'/',message:'Email verified. You can now start your trial and activate messaging.'},{headers});
  }
  if(!['resend','ensure'].includes(body?.action))return NextResponse.json({error:'Invalid request'},{status:400,headers});
  const user=await identity(request);if(!user||user.role!=='OWNER')return NextResponse.json({error:'Studio owner sign-in required.'},{status:403,headers});
  const before=await studioEmailStatus(user.organization_id);
  if(body.action==='ensure'&&(!before.required||before.verified||before.linkActive))return NextResponse.json({sent:false,email:before.email,linkActive:before.linkActive,message:before.linkActive?`A verification link has already been requested for ${before.email}. Check your inbox.`:'Email verification is already complete.'},{headers});
  if(await verificationRateLimited('resend:'+user.id,5))return NextResponse.json({error:'Too many resend attempts. Try again later.'},{status:429,headers});
  const result=await requestStudioEmailVerification(user.organization_id,user.id,{plan:typeof body.plan==='string'?body.plan:undefined,aiAddon:body.aiAddon===true,onlyIfExpired:body.action==='ensure'});
  if(result.deliveryFailed)return NextResponse.json({error:'Email delivery is temporarily unavailable. Try again in one minute.'},{status:503,headers});
  const status=await studioEmailStatus(user.organization_id);
  return NextResponse.json({sent:result.sent,email:status.email,linkActive:status.linkActive,message:result.sent?`Verification email sent to ${status.email}. Check your inbox.`:status.linkActive?`A verification link has already been requested for ${status.email}. Check your inbox.`:'Please wait one minute before requesting another verification email.'},{headers});
 }catch{return NextResponse.json({error:'Email verification is temporarily unavailable.'},{status:503,headers});}
}
