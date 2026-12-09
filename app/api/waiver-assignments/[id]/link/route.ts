import {NextRequest,NextResponse} from 'next/server';
import {and,eq} from 'drizzle-orm';
import {protectedRoute,identity} from '@/packages/auth/server';
import {canAccessArtist} from '@/packages/inbox/state';
import {db} from '@/packages/db/src';
import {appointments,artists,externalWaiverAssignments,externalWaiverForms} from '@/packages/db/src/schema';
import {preparedConsentToken} from '@/packages/waivers/prepare-paid.server';
import {assignedFormUrl} from '@/packages/waivers/selection';
import {consentShareUrl} from '@/packages/waivers/share-link';
async function handleGET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const user=await identity(request);if(!user)return NextResponse.json({error:'Sign in required'},{status:401});
 const {id}=await params;
 const [row]=await db.select({assignment:externalWaiverAssignments,form:externalWaiverForms,artistUserId:artists.userId,appointment:appointments}).from(externalWaiverAssignments)
  .innerJoin(appointments,and(eq(appointments.id,externalWaiverAssignments.appointmentId),eq(appointments.organizationId,externalWaiverAssignments.organizationId)))
  .innerJoin(artists,and(eq(artists.id,appointments.artistId),eq(artists.organizationId,appointments.organizationId)))
  .innerJoin(externalWaiverForms,and(eq(externalWaiverForms.id,externalWaiverAssignments.waiverFormId),eq(externalWaiverForms.organizationId,externalWaiverAssignments.organizationId)))
  .where(and(eq(externalWaiverAssignments.id,id),eq(externalWaiverAssignments.organizationId,user.organization_id))).limit(1);
 if(!row||!canAccessArtist(user.role,user.id,row.artistUserId))return NextResponse.json({error:'Prepared form not found'},{status:404});
 if(['CANCELLED','NO_SHOW'].includes(row.appointment.status))return NextResponse.json({error:'Appointment is no longer eligible'},{status:409});
 const token=preparedConsentToken(row.assignment);if(!token)return NextResponse.json({error:'No unsent prepared form is available'},{status:409});
 const url=assignedFormUrl(row.form,token,process.env.NEXT_PUBLIC_APP_URL||request.nextUrl.origin);
 return NextResponse.redirect(consentShareUrl(row.form,token,url),{status:307,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}
export const GET=protectedRoute(handleGET,false);
