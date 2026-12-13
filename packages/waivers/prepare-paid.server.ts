import {studioFeatures} from '@/packages/billing/features.server';
import 'server-only';
import crypto from 'node:crypto';
import {and,eq,ne,sql} from 'drizzle-orm';
import {appointments,artists,clients,organizations,services,externalWaiverAssignments,externalWaiverForms,externalWaiverEvents,waiverSubmissions} from '@/packages/db/src/schema';
import {encryptComplianceSecret,decryptComplianceSecret} from '@/packages/compliance/secrets';
import {createConsentAssignment,type ConsentDatabase} from './versions.server';
import {ageOn,isConsentService,selectWaiverForm} from './selection';

type Assignment=typeof externalWaiverAssignments.$inferSelect;
export function preparedConsentToken(assignment:Assignment):string|null {
 const meta=assignment.providerMetadata as {preparedTokenEncrypted?:unknown}|null;
 if(!['PENDING','DELIVERY_FAILED'].includes(assignment.status)||typeof meta?.preparedTokenEncrypted!=='string')return null;
 const token=decryptComplianceSecret(meta.preparedTokenEncrypted);
 if(!/^[a-f0-9]{48}$/.test(token)||crypto.createHash('sha256').update(token).digest('hex')!==assignment.trackingTokenHash)throw Error('Prepared consent token is invalid.');
 return token;
}

/** Called inside payment settlement: preparation never creates or sends a message. */
export async function preparePaidAppointmentConsent(tx:ConsentDatabase,organizationId:string,appointmentId:string){
 if(!(await studioFeatures(organizationId)).consentForms)return null;
 await tx.execute(sql`SELECT id FROM ${appointments} WHERE id=${appointmentId} AND organization_id=${organizationId} FOR UPDATE`);
 const [row]=await tx.select({appointment:appointments,artist:artists,client:clients,organization:organizations,service:services}).from(appointments)
  .innerJoin(artists,and(eq(artists.id,appointments.artistId),eq(artists.organizationId,appointments.organizationId)))
  .innerJoin(clients,and(eq(clients.id,appointments.clientId),eq(clients.organizationId,appointments.organizationId)))
  .innerJoin(organizations,eq(organizations.id,appointments.organizationId))
  .innerJoin(services,and(eq(services.id,appointments.serviceId),eq(services.organizationId,appointments.organizationId),eq(services.artistId,appointments.artistId)))
  .where(and(eq(appointments.id,appointmentId),eq(appointments.organizationId,organizationId))).limit(1);
 if(!row||row.appointment.status!=='CONFIRMED'||row.appointment.depositStatus!=='PAID'||!row.organization.consentFormsEnabled||!row.artist.appointmentWaiverSendEnabled||!isConsentService(row.service.serviceType))return null;
 const [existing]=await tx.select().from(externalWaiverAssignments).where(and(eq(externalWaiverAssignments.organizationId,organizationId),eq(externalWaiverAssignments.appointmentId,appointmentId),ne(externalWaiverAssignments.status,'VOID'))).limit(1);
 if(existing)return existing;
 const [signed]=await tx.select({id:waiverSubmissions.id}).from(waiverSubmissions).where(and(eq(waiverSubmissions.organizationId,organizationId),eq(waiverSubmissions.appointmentId,appointmentId))).limit(1);
 if(signed)return null;
 const forms=await tx.select().from(externalWaiverForms).where(and(eq(externalWaiverForms.organizationId,organizationId),eq(externalWaiverForms.active,true)));
 const age=ageOn(row.client.dateOfBirth,row.appointment.startsAt);
 const form=selectWaiverForm(forms,{artistId:row.artist.id,serviceId:row.service.id,serviceType:row.service.serviceType,isMinor:age==null?null:age<18});
 if(!form)return null;
 await tx.execute(sql`SELECT id FROM ${externalWaiverForms} WHERE id=${form.id} AND organization_id=${organizationId} FOR UPDATE`);
 const [currentForm]=await tx.select().from(externalWaiverForms).where(and(eq(externalWaiverForms.id,form.id),eq(externalWaiverForms.organizationId,organizationId)));
 if(!currentForm||!selectWaiverForm([currentForm],{artistId:row.artist.id,serviceId:row.service.id,serviceType:row.service.serviceType,isMinor:age==null?null:age<18}))return null;

 const token=crypto.randomBytes(24).toString('hex');
 const assignment=await createConsentAssignment(tx,{organizationId,appointmentId,clientId:row.client.id,waiverFormId:form.id,status:'PENDING',dueAt:row.appointment.startsAt,trackingTokenHash:crypto.createHash('sha256').update(token).digest('hex'),providerMetadata:{preparedAfterDeposit:true,preparedTokenEncrypted:encryptComplianceSecret(token)}},form);
 await tx.insert(externalWaiverEvents).values({organizationId,assignmentId:assignment.id,action:'PREPARED_AFTER_DEPOSIT',details:{appointmentId}});
 return assignment;
}
