export const squarePaymentScopes=['ORDERS_READ','ORDERS_WRITE','PAYMENTS_READ','PAYMENTS_WRITE'] as const;
export function assertSquarePaymentSandbox(env:Record<string,string|undefined>=process.env){
 if(env.MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED!=='true'||env.SQUARE_ENVIRONMENT!=='sandbox'||!env.SQUARE_APPLICATION_ID?.startsWith('sandbox-'))throw Error('Square payments require the isolated sandbox configuration.');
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
