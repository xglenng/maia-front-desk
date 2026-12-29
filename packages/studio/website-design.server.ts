import 'server-only';
import {eq,sql} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {organizations,studioWebsiteDesigns} from '@/packages/db/src/schema';
import {bookingSlugSchema,websiteDesignSchema} from './website-design';
export async function websiteDesignRecord(organizationId:string){return (await db.select().from(studioWebsiteDesigns).where(eq(studioWebsiteDesigns.organizationId,organizationId)).limit(1))[0]||null;}
export function unpackPublishedDesign(value:unknown){
 if(!value||typeof value!=='object')return {design:null,aliases:[] as string[]};
 const { bookingAliases, ...design }=value as Record<string,unknown>;
 const parsed=websiteDesignSchema.safeParse(design);
 return {design:parsed.success?parsed.data:null,aliases:Array.isArray(bookingAliases)?bookingAliases.filter((alias):alias is string=>bookingSlugSchema.safeParse(alias).success):[]};
}
export function bookingAliasMatch(slug:string){
 return sql`(${studioWebsiteDesigns.published}->>'bookingSlug' = ${slug} OR ${studioWebsiteDesigns.published}->'bookingAliases' @> ${JSON.stringify([slug])}::jsonb)`;
}
export async function resolveBookingAlias(slug:string){
 const parsed=bookingSlugSchema.safeParse(slug);
 if(!parsed.success||parsed.data!==slug)return null;
 const [row]=await db.select({slug:organizations.slug}).from(studioWebsiteDesigns)
  .innerJoin(organizations,eq(organizations.id,studioWebsiteDesigns.organizationId))
  .where(bookingAliasMatch(slug)).limit(1);
 return row?.slug??null;
}
export async function publicWebsiteDesign(organizationId:string,preview=false){
 try{const row=await websiteDesignRecord(organizationId);if(!preview)return unpackPublishedDesign(row?.published).design;const design=websiteDesignSchema.safeParse(row?.draft);return design.success?design.data:null;}
 catch(error){const code=(error as {code?:string;cause?:{code?:string}}).code||(error as {cause?:{code?:string}}).cause?.code;if(code==='42P01')return null;throw error;}
}
