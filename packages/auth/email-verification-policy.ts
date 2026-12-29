/** Configuration and outbound messaging paths require a verified new studio owner. */
export function verificationRequiredForRoute(path:string,method:string){
 if(path==='/api/integrations/meta/connect'||path==='/api/integrations/meta/callback')return true;
 if(['GET','HEAD','OPTIONS'].includes(method))return false;
 return path==='/api/billing'||path==='/api/billing/pilot'||path==='/api/onboarding'||path==='/api/onboarding/welcome'||path.startsWith('/api/twilio/')||path.startsWith('/api/compliance/')||path==='/api/compliance'||path.startsWith('/api/integrations/meta/')||path.startsWith('/api/channels')||/^\/api\/inbox\/[^/]+\/(messages|draft)$/.test(path)||path==='/api/invoices'||path==='/api/waiver-assignments';
}
