import type {LocalGrant} from './trial-policy';
export type StudioAccess={state:'ready'|'verify_email'|'checkout_required'|'trial_expired'|'unavailable';next:string;legacy?:boolean;readOnly?:boolean;grant?:LocalGrant};
export function setupApi(path:string){return ['/api/billing','/api/billing/features','/api/billing/pilot'].includes(path);}
export function setupPage(path:string){return ['/settings/billing','/settings/billing/card','/help'].includes(path);}
export function readOnlyStudioApi(path:string,method:string){return ['GET','HEAD'].includes(method)&&/^\/api\/(dashboard|appointments|clients|inbox|invoices|services|items|studio|waivers|waiver-templates|waiver-assignments|requests|request-forms)(\/|$)/.test(path);}
export function readOnlyStudioPage(path:string){return path==='/'||/^\/(inbox|invoices|clients|requests)(\/|$)/.test(path);}
