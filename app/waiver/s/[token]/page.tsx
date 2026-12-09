import type {Metadata} from 'next';
import {consentShareBrand} from '@/packages/waivers/share-preview.server';
import {invoicePublicOrigin} from '@/packages/invoices/public-origin';
import {notFound} from 'next/navigation';
import NativeWaiver from '../../native-waiver';
import {expandConsentToken} from '@/packages/waivers/share-link';
const defaultMetadata={title:'Complete your consent form | Maia',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{token:string}>}):Promise<Metadata>{
 const token=expandConsentToken((await params).token);
 const brand=token?await consentShareBrand(token):null;
 if(!brand)return defaultMetadata;
 const title=`${brand.name} · Complete consent form`;
 return {...defaultMetadata,title,openGraph:{title,description:'Review and sign your consent form securely.',...(brand.logoId?{images:[new URL('/api/public/studio-logo/'+brand.logoId,invoicePublicOrigin()).href]}:{})}};
}
export default async function ConsentSharePage({params}:{params:Promise<{token:string}>}){
 const token=expandConsentToken((await params).token);
 if(!token)notFound();
 return <NativeWaiver token={token}/>;
}
