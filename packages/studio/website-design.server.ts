import 'server-only';
import {eq} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {studioWebsiteDesigns} from '@/packages/db/src/schema';
import {websiteDesignSchema} from './website-design';
export async function websiteDesignRecord(organizationId:string){return (await db.select().from(studioWebsiteDesigns).where(eq(studioWebsiteDesigns.organizationId,organizationId)).limit(1))[0]||null;}
export async function publicWebsiteDesign(organizationId:string,preview=false){
 try{const row=await websiteDesignRecord(organizationId);const design=websiteDesignSchema.safeParse(preview?row?.draft:row?.published);return design.success?design.data:null;}
 catch(error){const code=(error as {code?:string;cause?:{code?:string}}).code||(error as {cause?:{code?:string}}).cause?.code;if(code==='42P01')return null;throw error;}
}
