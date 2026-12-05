export const squarePaymentScopes=['ORDERS_READ','ORDERS_WRITE','PAYMENTS_READ','PAYMENTS_WRITE'] as const;
export function assertSquarePaymentSandbox(env:Record<string,string|undefined>=process.env){
 if(env.MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED!=='true'||env.SQUARE_ENVIRONMENT!=='sandbox'||!env.SQUARE_APPLICATION_ID?.startsWith('sandbox-'))throw Error('Square payments require the isolated sandbox configuration.');
}
export function assertSquarePaymentsEnabled(env:Record<string,string|undefined>=process.env):'sandbox'|'production'{
 if(env.SQUARE_ENVIRONMENT==='sandbox'){assertSquarePaymentSandbox(env);return 'sandbox';}
 if(env.SQUARE_ENVIRONMENT!=='production'||env.MAIA_SQUARE_PAYMENTS_ENABLED!=='true'||!env.SQUARE_APPLICATION_ID?.startsWith('sq0idp-')||!env.SQUARE_APPLICATION_SECRET||!env.SQUARE_WEBHOOK_SIGNATURE_KEY)throw Error('Square production payments are not configured.');
 const origin=new URL(env.NEXT_PUBLIC_APP_URL||'');
 const redirect=new URL(env.SQUARE_REDIRECT_URI||'');const webhook=new URL(env.SQUARE_WEBHOOK_NOTIFICATION_URL||'');
 if(origin.protocol!=='https:'||origin.username||origin.password||redirect.origin!==origin.origin||redirect.pathname!=='/api/integrations/square/callback'||redirect.search||redirect.hash||webhook.origin!==origin.origin||webhook.pathname!=='/api/payments/square/webhook'||webhook.search||webhook.hash)throw Error('Square production callbacks must use the configured HTTPS app origin.');
 return 'production';
}
export function requireSquarePaymentScopes(status:{merchant_id?:string;scopes?:string[]},merchantId:string){
 if(status.merchant_id!==merchantId||!squarePaymentScopes.every(scope=>status.scopes?.includes(scope)))throw Error('The studio owner must authorize Square payment permissions.');
}
export type SquareVerifiedPayment={id?:string;order_id?:string;location_id?:string;status?:string;amount_money?:{amount?:number;currency?:string};refunded_money?:{amount?:number;currency?:string}};
export function squarePaymentMatches(expected:{orderId:string;locationId:string;amountCents:number;currency:string},payment:SquareVerifiedPayment,paymentId:string){
 return payment.id===paymentId&&payment.order_id===expected.orderId&&payment.location_id===expected.locationId&&
 Number.isSafeInteger(payment.amount_money?.amount)&&payment.amount_money?.amount===expected.amountCents&&payment.amount_money?.currency===expected.currency.toUpperCase()&&
 ['COMPLETED','FAILED','CANCELED','APPROVED','PENDING'].includes(payment.status||'')&&!(Number(payment.refunded_money?.amount||0)>0);
}
