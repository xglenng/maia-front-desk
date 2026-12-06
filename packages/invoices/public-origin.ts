/** Dedicated invoice branding must not change registered provider callbacks. */
export function invoicePublicOrigin(){
 const url=new URL(process.env.MAIA_INVOICE_PUBLIC_URL||process.env.NEXT_PUBLIC_APP_URL||'');
 const local=url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname);
 if((url.protocol!=='https:'&&!local)||url.username||url.password)throw Error('Invoice sharing requires a secure app URL.');
 return url.origin;
}
