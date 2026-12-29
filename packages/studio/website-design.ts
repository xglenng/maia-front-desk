import {z} from 'zod';
export const websiteColors=z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(1).max(3);
export const websiteStyleSchema=z.object({layout:z.enum(['editorial','minimal','bold']),typography:z.enum(['serif','sans']),alignment:z.enum(['left','center']),corners:z.enum(['soft','square'])}).strict();
export const coverStyles = ['barber','hair','massage','nails','esthetics','tattoo','piercing','lashes','other'] as const;
export const websiteSocialLabels = { instagram: 'Instagram', facebook: 'Facebook', x: 'X / Twitter', pinterest: 'Pinterest', yelp: 'Yelp', website: 'Website' } as const;
const websiteLink = z.string().trim().max(500).refine(value => {
 if (!value) return true;
 try {
  const url = new URL(value);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
 } catch { return false; }
}, 'Enter an HTTP or HTTPS website address.');
export const bookingSlugSchema=z.string().trim().toLowerCase().min(3).max(50).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const websiteDesignSchema=websiteStyleSchema.extend({
 colors: websiteColors,
 bookingSlug: z.union([bookingSlugSchema,z.literal('')]).optional(),
 cover: z.union([z.enum(coverStyles), z.string().max(400_000).regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/)]).optional(),
 title: z.string().trim().max(50).optional(),
 about: z.string().trim().max(2000).optional(),
 links: z.object({instagram:websiteLink,facebook:websiteLink,x:websiteLink,pinterest:websiteLink,yelp:websiteLink,website:websiteLink}).partial().strict().optional(),
}).strict();
export type WebsiteDesign=z.infer<typeof websiteDesignSchema>;
export const defaultWebsiteDesign:WebsiteDesign={colors:['#303e35','#f7f4ef','#eceddc'],layout:'editorial',typography:'serif',alignment:'left',corners:'soft'};
export function websiteCoverSource(cover: WebsiteDesign['cover']) {
 if (!cover) return undefined;
 return cover.startsWith('data:') ? cover : `/onboarding/${cover}.webp`;
}
export function contrastingInk(color:string){
 const components=color.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const luminance=.2126*components[0]+.7152*components[1]+.0722*components[2];
 return (luminance+.05)/.05>=1.05/(luminance+.05)?'#000000':'#ffffff';
}
export function websiteDesignStyle(design:WebsiteDesign){
 const [primary,background='#f7f4ef',accent=primary]=design.colors;
 return {'--site-primary':primary,'--site-background':background,'--site-accent':accent,'--site-ink':contrastingInk(background),'--site-hero-ink':contrastingInk(primary),'--site-accent-ink':contrastingInk(accent),'--site-font':design.typography==='serif'?'Georgia, serif':'Arial, sans-serif','--site-radius':design.corners==='square'?'0px':'22px','--site-align':design.alignment};
}
