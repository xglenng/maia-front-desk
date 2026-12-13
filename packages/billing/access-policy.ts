export type StudioAccess={state:'ready'|'verify_email'|'checkout_required'|'unavailable';next:string;legacy?:boolean};
export function setupApi(path:string){return path==='/api/billing'||path==='/api/billing/features';}
export function setupPage(path:string){return (path==='/settings/billing'||path==='/settings/billing/card')||path==='/help';}
