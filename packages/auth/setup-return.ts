import {billingSelection} from '@/packages/billing/plans';
export function setupReturnPath(value: string | null): string {
  if(value?.startsWith('/settings/billing/card?')){const selection=billingSelection(value.split('?')[1]);return '/settings/billing/card?'+new URLSearchParams({plan:selection.plan,...(selection.aiAddon&&selection.plan!=='premium'?{ai:'1'}:{})});}
  return value === '/onboarding' || value === '/help' ? value : '/';
}
