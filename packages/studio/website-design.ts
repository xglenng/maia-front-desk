import {z} from 'zod';
export const websiteColors=z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(1).max(3);
export const websiteStyleSchema=z.object({layout:z.enum(['editorial','minimal','bold']),typography:z.enum(['serif','sans']),alignment:z.enum(['left','center']),corners:z.enum(['soft','square'])}).strict();
export const websiteDesignSchema=websiteStyleSchema.extend({colors:websiteColors}).strict();
export type WebsiteDesign=z.infer<typeof websiteDesignSchema>;
export const defaultWebsiteDesign:WebsiteDesign={colors:['#303e35','#f7f4ef','#eceddc'],layout:'editorial',typography:'serif',alignment:'left',corners:'soft'};
export function contrastingInk(color:string){
 const components=color.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const luminance=.2126*components[0]+.7152*components[1]+.0722*components[2];
 return (luminance+.05)/.05>=1.05/(luminance+.05)?'#000000':'#ffffff';
}
export function websiteDesignStyle(design:WebsiteDesign){
 const [primary,background='#f7f4ef',accent=primary]=design.colors;
 return {'--site-primary':primary,'--site-background':background,'--site-accent':accent,'--site-ink':contrastingInk(background),'--site-hero-ink':contrastingInk(primary),'--site-accent-ink':contrastingInk(accent),'--site-font':design.typography==='serif'?'Georgia, serif':'Arial, sans-serif','--site-radius':design.corners==='square'?'0px':'22px','--site-align':design.alignment};
}
