import {websiteSetupHref} from '@/packages/onboarding/website-setup-policy';
import {guidedSetupWelcomePath} from '@/packages/onboarding/welcome';
import {setupReturnHref,setupScreens,setupStages} from '@/packages/onboarding/wizard';
import {setupAccountPath} from './setup-account';
import {billingSelection} from '@/packages/billing/plans';
export function setupReturnPath(value: string | null): string {
  if(value===guidedSetupWelcomePath||value===websiteSetupHref||value==='/studio-welcome'||value==='/studio-welcome/texting'||value==='/compliance?from=welcome-sms')return value;
  if(value?.startsWith('/setup-account?')){try{return setupAccountPath(new URLSearchParams(value.split('?')[1]).get('owner')||'',new URLSearchParams(value.split('?')[1]).has('plan')?value.split('?')[1]:undefined);}catch{return '/';}}
  if(value?.startsWith('/settings/billing/card?')){const selection=billingSelection(value.split('?')[1]);return '/settings/billing/card?'+new URLSearchParams({plan:selection.plan,...(selection.aiAddon&&selection.plan!=='premium'?{ai:'1'}:{})});}
  if(!value?.startsWith('/')||value.startsWith('//')||value.includes('\\'))return '/';
  const url=new URL(value,'https://maia.invalid');
  if(url.origin!=='https://maia.invalid'||url.searchParams.has('next'))return '/';
  if(url.pathname==='/onboarding'){
    const stage=url.searchParams.get('step'),item=url.searchParams.get('item');
    const target=stage&&setupStages.some(row=>row.id===stage)?setupReturnHref(stage,'studio',item):url.searchParams.get('advanced')==='1'?'/onboarding?advanced=1':'/onboarding';
    const artist=url.searchParams.get('artistId');return artist&&/^[a-f0-9-]{36}$/i.test(artist)?target+(target.includes('?')?'&':'?')+'artistId='+artist:target;
  }
  if(url.pathname==='/settings/payments'){
    const query=new URLSearchParams(),artist=url.searchParams.get('artistId');
    if(artist&&/^[a-f0-9-]{36}$/i.test(artist))query.set('artistId',artist);
    if(url.searchParams.get('welcome')==='1')query.set('welcome','1');
    const stage=url.searchParams.get('onboardingStep'),item=url.searchParams.get('onboardingItem');
    if(setupScreens.some(row=>row.stage===stage&&row.id===item)){query.set('onboardingStep',stage!);query.set('onboardingItem',item!);}
    return '/settings/payments'+(query.size?'?'+query:'');
  }
  return value === '/help' ? value : '/';
}

export function setupLoginHref(path:string){const next=setupReturnPath(path);return next==='/'?'/login':'/login?next='+encodeURIComponent(next);}
