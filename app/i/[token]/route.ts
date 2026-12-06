import {resolveShortInvoice} from '@/packages/invoices/short-share.server';
import {createInvoiceShareUrl} from '@/packages/invoices/share-token.server';
import {GET as invoicePage} from '@/app/pay/invoice/[token]/route';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 const row=await resolveShortInvoice(token);
 // Render the existing branded page directly: the browser keeps the short URL,
 // and its preview image and all Stripe/Square validation remain shared.
 const legacy=row?new URL(createInvoiceShareUrl(row)).pathname.split('/').at(-1)!:'invalid';
 return invoicePage(request,{params:Promise.resolve({token:legacy})});
}
