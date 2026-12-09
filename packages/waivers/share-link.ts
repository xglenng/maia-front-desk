import {invoicePublicOrigin} from '@/packages/invoices/public-origin';
// Lossless encoding retains all 192 bits of the existing assignment capability.
export function compactConsentToken(token:string){
 if(!/^[a-f0-9]{48}$/.test(token))throw Error('Invalid consent token.');
 return Buffer.from(token,'hex').toString('base64url');
}
export function expandConsentToken(token:string){
 if(!/^[A-Za-z0-9_-]{32}$/.test(token))return null;
 const bytes=Buffer.from(token,'base64url');
 return bytes.length===24&&bytes.toString('base64url')===token?bytes.toString('hex'):null;
}
export function consentShareUrl(form:{provider:string},token:string,fallback:string){
 if(form.provider!=='MAIA')return fallback;
 return new URL('/waiver/s/'+compactConsentToken(token),invoicePublicOrigin()).href;
}
