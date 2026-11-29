import {headers} from 'next/headers';
import {NextRequest} from 'next/server';
import {notFound} from 'next/navigation';
import {identity} from '@/packages/auth/server';
import {platformAdmin} from '@/packages/usage/metrics';
import PlatformDashboard from './dashboard';
export const dynamic='force-dynamic';
export const metadata={title:'Maia platform dashboard',robots:{index:false,follow:false}};
export default async function PlatformPage(){
 const user=await identity(new NextRequest('http://localhost/platform',{headers:await headers()}), true);
 if(!user||!platformAdmin(user.id))notFound();
 return <PlatformDashboard/>;
}
