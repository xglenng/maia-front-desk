/** SMS opt-in/compliance and existing client signatures remain available on every plan. */
export function paidConsentMutation(path:string,method:string){return ['POST','PUT','PATCH'].includes(method)&&(path==='/api/waivers'||path==='/api/waiver-integrations'||path.startsWith('/api/waiver-integrations/'));}
export function paidAiMutation(path:string,method:string){return ['POST','PUT','PATCH'].includes(method)&&path==='/api/ai/settings';}
