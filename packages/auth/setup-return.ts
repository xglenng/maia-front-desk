import {setupAccountPath} from './setup-account';
import {billingSelection} from '@/packages/billing/plans';
export function setupReturnPath(value: string | null): string {
  if(value?.startsWith('/setup-account?')){try{return setupAccountPath(new URLSearchParams(value.split('?')[1]).get('owner')||'',new URLSearchParams(value.split('?')[1]).has('plan')?value.split('?')[1]:undefined);}catch{return '/';}}
  if(value?.startsWith('/settings/billing/card?')){const selection=billingSelection(value.split('?')[1]);return '/settings/billing/card?'+new URLSearchParams({plan:selection.plan,...(selection.aiAddon&&selection.plan!=='premium'?{ai:'1'}:{})});}
  return value === '/onboarding' || value === '/help' ? value : '/';
}
