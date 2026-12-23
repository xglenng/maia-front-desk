import type {LocalGrant} from './trial-policy';
export type StudioAccess={state:'ready'|'verify_email'|'checkout_required'|'trial_expired'|'unavailable';next:string;legacy?:boolean;readOnly?:boolean;grant?:LocalGrant};
export function studioAccessMessage(state:StudioAccess['state']){
 switch(state){
  case 'ready':return '';
  case 'verify_email':return 'Verify your studio owner email to continue.';
  case 'unavailable':return 'Unable to confirm your subscription. Please retry or contact support.';
  case 'checkout_required':return 'This account still uses the earlier subscription setup. Contact Maia support to review eligibility for a card-free trial.';
  case 'trial_expired':return 'Your trial has ended. Subscribe or redeem an invited pilot pass to continue. Your records are preserved.';
 }
}
export function setupApi(path:string){return ['/api/billing','/api/billing/features','/api/billing/pilot'].includes(path);}
export function setupPage(path:string){return ['/settings/billing','/settings/billing/card','/help'].includes(path);}
export function readOnlyStudioApi(path:string,method:string){return ['GET','HEAD'].includes(method)&&/^\/api\/(dashboard|appointments|clients|inbox|invoices|services|items|studio|waivers|waiver-templates|waiver-assignments|requests|request-forms)(\/|$)/.test(path);}
export function readOnlyStudioPage(path:string){return path==='/'||/^\/(inbox|invoices|clients|requests)(\/|$)/.test(path);}
