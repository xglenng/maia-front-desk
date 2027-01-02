import {manualIndustryFor, manualIndustrySchema, matchesManualService} from '@/packages/waivers/manual-consent';
import {consentServiceScope,isConsentService} from '@/packages/waivers/selection';
import {contentHash,latestConsentVersion} from '@/packages/waivers/versions.server';
import {canManageStudioSettings} from '@/packages/auth/settings-policy';
import {canManageForm,nativeDefinition,publicFormUrl} from '@/packages/waivers/forms';
import crypto from "node:crypto";
import { protectedSettingsRoute as protectedRoute, identity } from "@/packages/auth/server";
import { encryptComplianceSecret, decryptComplianceSecret } from "@/packages/compliance/secrets";
import { listJotformForms, parseJotformCredentials } from "@waivers/providers";
import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@db/index";
import { artists, organizations, consentFormVersions, externalWaiverAssignments, externalWaiverForms, services, studioLogoAssets, waiverProviderConnections, waiverTemplates } from "@db/schema";
import {isMissingStudioLogoTable} from '@/packages/waivers/studio-logo-schema';

const schema = z.discriminatedUnion("action", [
 z.object({action:z.literal("ADD_NATIVE_FORM"),manualIndustry:manualIndustrySchema.optional(),name:z.string().trim().min(1).max(160),definition:nativeDefinition,artistId:z.string().uuid().nullable().optional(),audience:z.enum(["ANY","ADULT","MINOR"]).default("ADULT"),serviceId:z.string().uuid().nullable().optional(),active:z.boolean().optional()}),
  z.object({ action: z.literal("CONNECT_JOTFORM"), apiKey: z.string().min(10), region: z.enum(["STANDARD", "EU", "HIPAA"]).default("STANDARD"), label: z.string().min(1).max(80).default("Jotform") }),
  z.object({ action: z.literal("SYNC"), connectionId: z.string().uuid() }),
  z.object({ action: z.literal("ROTATE_WEBHOOK"), connectionId: z.string().uuid() }),
  z.object({ action: z.literal("ADD_CUSTOM_FORM"), name: z.string().min(1).max(160), formUrl: publicFormUrl, category: z.string().min(1).max(40).default("GENERAL"), audience: z.enum(["ANY", "ADULT", "MINOR"]).default("ANY"), artistId: z.string().uuid().nullable().optional(), serviceId: z.string().uuid().nullable().optional(), priority: z.number().int().min(0).max(1000).default(100), collectsMedicalData: z.boolean().default(false) }),
  z.object({ action: z.literal("UPDATE_FORM"), serviceTypeScope:z.enum(["TATTOO","PIERCING"]).nullable().optional(), formId: z.string().uuid(), category: z.string().min(1).max(40), audience: z.enum(["ANY", "ADULT", "MINOR"]), artistId: z.string().uuid().nullable(), serviceId: z.string().uuid().nullable(), priority: z.number().int().min(0).max(1000), active: z.boolean(), collectsMedicalData: z.boolean() }),
  z.object({ action: z.literal("DELETE_FORM"), formId: z.string().uuid() }),
]);
const notArchived=sql`coalesce(${externalWaiverForms.metadata}->>'archived', 'false') <> 'true'`;

async function syncConnection(connection: typeof waiverProviderConnections.$inferSelect) {
  if (connection.provider !== "JOTFORM" || !connection.credentialsEncrypted) throw new Error("This connection cannot be synchronized.");
  const credentials = parseJotformCredentials(decryptComplianceSecret(connection.credentialsEncrypted));
  const forms = await listJotformForms(credentials.apiKey, credentials.region);
  let imported = 0;
  for (const form of forms) {
    const [existing] = await db.select().from(externalWaiverForms).where(and(eq(externalWaiverForms.connectionId, connection.id), eq(externalWaiverForms.externalFormId, form.externalId))).limit(1);
    if (existing) await db.update(externalWaiverForms).set({ name: form.name, formUrl: form.url, metadata: sql`coalesce(${externalWaiverForms.metadata}, '{}'::jsonb) || ${JSON.stringify({...form.metadata,providerStatus:form.status})}::jsonb`, updatedAt: new Date() }).where(eq(externalWaiverForms.id, existing.id));
    else await db.insert(externalWaiverForms).values({ organizationId: connection.organizationId, connectionId: connection.id, provider: "JOTFORM", externalFormId: form.externalId, name: form.name, formUrl: form.url, completionMode: "WEBHOOK", metadata: { ...form.metadata, providerStatus: form.status } });
    imported++;
  }
  await db.update(waiverProviderConnections).set({ lastSyncedAt: new Date(), status: "ACTIVE", updatedAt: new Date() }).where(eq(waiverProviderConnections.id, connection.id));
  return imported;
}

async function loadActiveStudioLogo(organizationId: string) {
  try {
    const rows=await db.select({id:studioLogoAssets.id}).from(studioLogoAssets).where(and(eq(studioLogoAssets.organizationId,organizationId),eq(studioLogoAssets.active,true))).limit(1);
    return {assetId:rows[0]?.id??null,available:true};
  } catch (error) {
    if (isMissingStudioLogoTable(error)) {
      console.warn("Waiver logo unavailable: studio_logo_assets migration is pending.");
      return {assetId:null,available:false};
    }
    throw error;
  }
}

async function handleGET(request: NextRequest) {
  const user = await identity(request);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const organizationId = user.organization_id;
  const [connections, forms, artistRows, serviceRows, organizationRows, ownArtists, logo] = await Promise.all([
    db.select({ id: waiverProviderConnections.id, provider: waiverProviderConnections.provider, label: waiverProviderConnections.label, settings: waiverProviderConnections.settings, status: waiverProviderConnections.status, lastSyncedAt: waiverProviderConnections.lastSyncedAt }).from(waiverProviderConnections).where(eq(waiverProviderConnections.organizationId, organizationId)).orderBy(asc(waiverProviderConnections.createdAt)),
    db.select().from(externalWaiverForms).where(and(eq(externalWaiverForms.organizationId, organizationId),notArchived)).orderBy(asc(externalWaiverForms.priority), asc(externalWaiverForms.name)),
    db.select({ id: artists.id, name: artists.displayName }).from(artists).where(eq(artists.organizationId, organizationId)).orderBy(asc(artists.displayName)),
    db.select({ id: services.id, name: services.name, artistId: services.artistId, serviceType: services.serviceType }).from(services).where(and(eq(services.organizationId, organizationId), eq(services.active, true))).orderBy(asc(services.name)),
    db.select({name:organizations.name,publicName:organizations.publicName}).from(organizations).where(eq(organizations.id,organizationId)).limit(1),
    db.select({id:artists.id,name:artists.displayName}).from(artists).where(and(eq(artists.organizationId,organizationId),eq(artists.userId,user.id))).orderBy(asc(artists.displayName)),
    loadActiveStudioLogo(organizationId),
  ]);
  const ownRows=canManageStudioSettings(user.role)?artistRows:ownArtists;
  const ids=ownRows.map(a=>a.id);
  return NextResponse.json({ studioBrand:organizationRows[0]?.publicName?.trim()||organizationRows[0]?.name||'', currentArtist:ownArtists.length===1?ownArtists[0]:null, artistProfileCount:ownArtists.length, studioLogoAssetId:logo.assetId, studioLogoAvailable:logo.available, isOwner:canManageStudioSettings(user.role),connections:canManageStudioSettings(user.role)?connections:[], forms:forms.filter(f=>canManageStudioSettings(user.role)||f.artistId&&ids.includes(f.artistId)).map(f=>({...f,manualIndustry:manualIndustryFor(f),serviceTypeScope:consentServiceScope(f),canDelete:canManageForm(user.role,ownArtists.map(a=>a.id),f.artistId)})), artists:ownRows, services:serviceRows.filter(s=>canManageStudioSettings(user.role)||ids.includes(s.artistId)) });
}

async function handlePOST(request: NextRequest) {
  const user = await identity(request);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const organizationId = user.organization_id;
  const ownArtists=await db.select({id:artists.id}).from(artists).where(and(eq(artists.organizationId,organizationId),eq(artists.userId,user.id)));
  const ownIds=ownArtists.map(a=>a.id);
  const input=parsed.data;
  if (['ADD_NATIVE_FORM','ADD_CUSTOM_FORM','CONNECT_JOTFORM','SYNC'].includes(input.action)) {
    const [organization] = await db.select({ enabled: organizations.consentFormsEnabled }).from(organizations).where(eq(organizations.id, organizationId));
    if (!organization?.enabled) return NextResponse.json({error:'Enable consent forms in business settings before creating or importing one.'},{status:409});
  }
  if(['CONNECT_JOTFORM','SYNC','ROTATE_WEBHOOK'].includes(input.action)&&!canManageStudioSettings(user.role))return NextResponse.json({error:'Only the studio owner can manage shared provider credentials.'},{status:403});
  let linkedServiceType: string | undefined;
  if(input.action==='ADD_NATIVE_FORM'||input.action==='ADD_CUSTOM_FORM'||input.action==='UPDATE_FORM'){
   if(!canManageStudioSettings(user.role))return NextResponse.json({error:'Choose one of your own artist profiles.'},{status:403});
   if(input.artistId){const [artist]=await db.select({id:artists.id}).from(artists).where(and(eq(artists.id,input.artistId),eq(artists.organizationId,organizationId)));if(!artist)return NextResponse.json({error:'Artist not found.'},{status:404});}
   if(input.serviceId){
    const [service]=await db.select().from(services).where(and(eq(services.id,input.serviceId),eq(services.organizationId,organizationId)));
    const artistId=input.action==='ADD_NATIVE_FORM'?ownArtists[0]?.id:input.artistId;
    if(!service||artistId&&service.artistId!==artistId)return NextResponse.json({error:'Service does not belong to this artist.'},{status:400});
    linkedServiceType=service.serviceType;
    if(input.action!=='UPDATE_FORM'){
     const manual=input.action==='ADD_NATIVE_FORM'&&input.manualIndustry;
     if(manual ? !matchesManualService(manual,linkedServiceType) : !isConsentService(linkedServiceType))
      return NextResponse.json({error:'Choose a service matching this consent form.'},{status:400});
    }
   }
  }
  if(input.action==='ADD_NATIVE_FORM'){
   if(input.manualIndustry && !input.serviceId && input.active!==false)
    return NextResponse.json({error:'Choose a matching service or save the form as inactive.'},{status:400});
   const ownProfile=ownArtists.length===1?ownArtists[0]:null;
   if(!ownProfile)return NextResponse.json({error:ownArtists.length?'More than one artist profile is linked to your sign-in. Ask the studio owner to resolve the profile before saving a form.':'No artist profile is linked to your sign-in in this studio. Ask the studio owner to create an artist profile and link it to your user before saving a form.'},{status:409});
   if(input.artistId&&input.artistId!==ownProfile.id)return NextResponse.json({error:'A consent form can only be created for the artist profile linked to your sign-in.'},{status:403});
   if(input.definition.logoAssetId){
    const [logo]=await db.select({id:studioLogoAssets.id}).from(studioLogoAssets).where(and(eq(studioLogoAssets.id,input.definition.logoAssetId),eq(studioLogoAssets.organizationId,organizationId),eq(studioLogoAssets.active,true)));
    if(!logo)return NextResponse.json({error:'Studio logo not found.'},{status:400});
   }
   if(input.definition.fields?.some(field=>field.type==='PHOTO_ID')){const {identityImageStorageReady}=await import('@/packages/waivers/identity-image.server');if(!identityImageStorageReady())return NextResponse.json({error:'Private photo ID storage must be configured before saving this form.'},{status:503});}
   const form=await db.transaction(async tx=>{
    const [template]=await tx.insert(waiverTemplates).values({organizationId,name:input.name,body:input.definition.body,active:false}).returning();
    const [created]=await tx.insert(externalWaiverForms).values({organizationId,name:input.name,provider:'MAIA',formUrl:'/waiver',artistId:ownProfile.id,audience:input.audience,serviceId:input.serviceId,active:input.active,completionMode:'HOSTED',metadata:{templateId:template.id,definition:input.definition,manualIndustry:input.manualIndustry}}).returning();
    await tx.insert(consentFormVersions).values({organizationId,formId:created.id,version:1,name:input.name,audience:input.audience,definition:input.definition,templateId:template.id,contentHash:contentHash(input.name,input.audience,input.definition),createdByUserId:user.id});
    return created;
   });return NextResponse.json({form},{status:201});
  }
  if (parsed.data.action === "CONNECT_JOTFORM") {
    const forms = await listJotformForms(parsed.data.apiKey, parsed.data.region);
    const secret = crypto.randomBytes(32).toString("hex");
    const credentialsEncrypted = encryptComplianceSecret(JSON.stringify({ apiKey: parsed.data.apiKey, region: parsed.data.region }));
    const existing = (await db.select().from(waiverProviderConnections).where(and(eq(waiverProviderConnections.organizationId, organizationId), eq(waiverProviderConnections.provider, "JOTFORM"))).limit(1))[0];
    const values = { label: parsed.data.label, credentialsEncrypted, settings: { region: parsed.data.region }, webhookSecretHash: crypto.createHash("sha256").update(secret).digest("hex"), webhookSecretEncrypted: encryptComplianceSecret(secret), status: "ACTIVE", updatedAt: new Date() };
    const connection = existing ? (await db.update(waiverProviderConnections).set(values).where(eq(waiverProviderConnections.id, existing.id)).returning())[0] : (await db.insert(waiverProviderConnections).values({ organizationId, provider: "JOTFORM", ...values }).returning())[0];
    const imported = await syncConnection(connection);
    const base = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
    return NextResponse.json({ connectionId: connection.id, formsAvailable: forms.length, formsImported: imported, webhookUrl: `${base}/api/waivers/webhooks/jotform/${connection.id}?secret=${secret}`, note: "Add this webhook URL to every imported Jotform and add a hidden field with the unique name waiverToken." });
  }
  if (parsed.data.action === "SYNC") {
    const [connection] = await db.select().from(waiverProviderConnections).where(and(eq(waiverProviderConnections.id, parsed.data.connectionId), eq(waiverProviderConnections.organizationId, organizationId)));
    if (!connection) return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    return NextResponse.json({ imported: await syncConnection(connection) });
  }
  if (parsed.data.action === "ROTATE_WEBHOOK") {
    const [connection] = await db.select().from(waiverProviderConnections).where(and(eq(waiverProviderConnections.id, parsed.data.connectionId), eq(waiverProviderConnections.organizationId, organizationId), eq(waiverProviderConnections.provider, "JOTFORM")));
    if (!connection) return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    const secret = crypto.randomBytes(32).toString("hex");
    await db.update(waiverProviderConnections).set({ webhookSecretHash: crypto.createHash("sha256").update(secret).digest("hex"), webhookSecretEncrypted: encryptComplianceSecret(secret), updatedAt: new Date() }).where(eq(waiverProviderConnections.id, connection.id));
    const base = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
    return NextResponse.json({ webhookUrl: `${base}/api/waivers/webhooks/jotform/${connection.id}?secret=${secret}`, note: "Replace the previous webhook URL on every imported Jotform. The previous URL is now invalid." });
  }
  if (parsed.data.action === "ADD_CUSTOM_FORM") {
    const [form] = await db.insert(externalWaiverForms).values({ organizationId, provider: "CUSTOM", name: parsed.data.name, formUrl: parsed.data.formUrl, category: parsed.data.category, audience: parsed.data.audience, artistId: parsed.data.artistId ?? null, serviceId: parsed.data.serviceId ?? null, priority: parsed.data.priority, collectsMedicalData: parsed.data.collectsMedicalData, completionMode: "MANUAL" }).returning();
    return NextResponse.json({ form }, { status: 201 });
  }
  if(input.action==="DELETE_FORM"){
    if(!canManageStudioSettings(user.role))return NextResponse.json({error:"Waiver form not found"},{status:404});
    if(user.role!=="OWNER"&&!ownIds.length)return NextResponse.json({error:"Waiver form not found"},{status:404});
    const formAccess=user.role==="OWNER"?undefined:inArray(externalWaiverForms.artistId,ownIds);
    const [archived]=await db.update(externalWaiverForms).set({metadata:sql`coalesce(${externalWaiverForms.metadata}, '{}'::jsonb) || '{"archived":true}'::jsonb`,updatedAt:new Date()})
      .where(and(eq(externalWaiverForms.id,input.formId),eq(externalWaiverForms.organizationId,organizationId),formAccess,eq(externalWaiverForms.active,false),notArchived)).returning({id:externalWaiverForms.id});
    if(archived)return NextResponse.json({success:true});
    const [existing]=await db.select({name:externalWaiverForms.name,active:externalWaiverForms.active}).from(externalWaiverForms).where(and(eq(externalWaiverForms.id,input.formId),eq(externalWaiverForms.organizationId,organizationId),formAccess,notArchived));
    if(!existing)return NextResponse.json({error:"Waiver form not found"},{status:404});
    return NextResponse.json({error:`The routing rule for "${existing.name}" is active. Edit the form and turn off Active before deleting it.`},{status:409});
  }
  if(input.action!=="UPDATE_FORM")return NextResponse.json({error:"Unknown action"},{status:400});
  const result=await db.transaction(async tx=>{
    await tx.execute(sql`SELECT id FROM ${externalWaiverForms} WHERE id=${input.formId} AND organization_id=${organizationId} FOR UPDATE`);
    const [existingForm]=await tx.select().from(externalWaiverForms).where(and(eq(externalWaiverForms.id,input.formId),eq(externalWaiverForms.organizationId,organizationId),notArchived));
    if(!existingForm||!canManageForm(user.role,ownIds,existingForm.artistId))return {error:"Waiver form not found",status:404} as const;
    if(user.role!=="OWNER"&&(!input.artistId||!ownIds.includes(input.artistId)))return {error:"Choose one of your own artist profiles.",status:403} as const;
    const manual=manualIndustryFor(existingForm);
    if(manual){
      if(input.artistId!==existingForm.artistId || input.serviceTypeScope || (input.active && !input.serviceId) ||
         (input.serviceId && !matchesManualService(manual,linkedServiceType)))
        return {error:'Choose a matching service for this provider or save the form as inactive.',status:400} as const;
    } else if(input.serviceId && (!isConsentService(linkedServiceType) || input.serviceTypeScope && linkedServiceType!==input.serviceTypeScope)){
      return {error:'The service does not match the selected consent service type.',status:400} as const;
    }
    if(existingForm.provider==="MAIA"&&existingForm.audience!==input.audience){
      if(await latestConsentVersion(tx,organizationId,existingForm.id))return {error:"Use Edit form and publish a new version to change this consent form’s audience.",status:409} as const;
      const [issued]=await tx.select({id:externalWaiverAssignments.id}).from(externalWaiverAssignments).where(and(
        eq(externalWaiverAssignments.organizationId,organizationId),
        eq(externalWaiverAssignments.waiverFormId,existingForm.id),
        sql`${externalWaiverAssignments.status} <> 'VOID'`
      )).limit(1);
      if(issued)return {error:"This form has issued links whose original audience was not saved. Changing its audience could change those links; review them before making this change.",status:409} as const;
    }
    const [form]=await tx.update(externalWaiverForms).set({...(input.serviceTypeScope!==undefined?{metadata:sql`coalesce(${externalWaiverForms.metadata}, '{}'::jsonb) || ${JSON.stringify({serviceTypeScope:input.serviceTypeScope})}::jsonb`}:{}),category:input.category,audience:input.audience,artistId:input.artistId,serviceId:input.serviceId,priority:input.priority,active:input.active,collectsMedicalData:input.collectsMedicalData,updatedAt:new Date()}).where(and(eq(externalWaiverForms.id,existingForm.id),eq(externalWaiverForms.organizationId,organizationId),notArchived)).returning();
    return {form} as const;
  });
  if('error' in result)return NextResponse.json({error:result.error},{status:result.status});
  return NextResponse.json({form:result.form});
}

export const GET = protectedRoute(handleGET, false);
export const POST = protectedRoute(handlePOST, false);
