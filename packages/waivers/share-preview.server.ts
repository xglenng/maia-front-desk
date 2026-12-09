import {createHash} from 'node:crypto';
import {and,eq,inArray,notInArray,gt} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {externalWaiverAssignments as assignments,externalWaiverForms as forms,appointments,organizations,consentFormVersions,studioLogoAssets} from '@/packages/db/src/schema';
import {nativeDefinition} from './forms';
// Preview crawlers receive business branding only, never client answers or signatures.
export async function consentShareBrand(token:string){
 const [row]=await db.select({organizationId:assignments.organizationId,name:organizations.name,versionId:assignments.nativeVersionId,formId:forms.id,metadata:forms.metadata}).from(assignments)
 .innerJoin(forms,and(eq(forms.id,assignments.waiverFormId),eq(forms.organizationId,assignments.organizationId)))
 .innerJoin(appointments,and(eq(appointments.id,assignments.appointmentId),eq(appointments.organizationId,assignments.organizationId)))
 .innerJoin(organizations,eq(organizations.id,assignments.organizationId))
 .where(and(eq(assignments.trackingTokenHash,createHash('sha256').update(token).digest('hex')),eq(forms.provider,'MAIA'),inArray(assignments.status,['PENDING','SENT','DELIVERY_FAILED']),notInArray(appointments.status,['CANCELLED','NO_SHOW']),gt(appointments.startsAt,new Date(Date.now()-7*86400000)))).limit(1);
 if(!row)return null;
 const [version]=row.versionId?await db.select({definition:consentFormVersions.definition}).from(consentFormVersions).where(and(eq(consentFormVersions.id,row.versionId),eq(consentFormVersions.formId,row.formId),eq(consentFormVersions.organizationId,row.organizationId))).limit(1):[];
 const definition=nativeDefinition.safeParse(row.versionId?version?.definition:(row.metadata as {definition?:unknown})?.definition);
 const logoId=definition.success?definition.data.logoAssetId:null;
 const [logo]=logoId?await db.select({id:studioLogoAssets.id}).from(studioLogoAssets).where(and(eq(studioLogoAssets.id,logoId),eq(studioLogoAssets.organizationId,row.organizationId))).limit(1):[];
 return {name:row.name,logoId:logo?.id};
}
