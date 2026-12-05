import {squareEnvironment} from '@/packages/scheduling/square/config';
import {createHash} from 'node:crypto';
import {isLosslessNumber} from 'lossless-json';
import {SquareApiClient} from '@/packages/scheduling/square/client';
export const squareInvoiceScopes=['MERCHANT_PROFILE_READ','CUSTOMERS_READ','CUSTOMERS_WRITE','ORDERS_READ','ORDERS_WRITE','PAYMENTS_READ','PAYMENTS_WRITE','INVOICES_READ','INVOICES_WRITE'] as const;
export type SquareMoney={amount:number;currency:string};
export type SquareInvoice={id:string;version:number;location_id:string;order_id:string;status:string;public_url?:string;invoice_number?:string;created_at?:string;payment_requests?:Array<{request_type:string;due_date?:string;computed_amount_money?:SquareMoney;total_completed_amount_money?:SquareMoney}>};
export type SquareOrder={id:string;location_id:string;reference_id?:string;metadata?:Record<string,string>;total_money?:SquareMoney;tenders?:Array<{id:string;payment_id?:string;amount_money?:SquareMoney}>};
export type SquareRefund={id:string;status:string;payment_id:string;location_id?:string;amount_money:SquareMoney};
function numbers(value:unknown):unknown{
 if(isLosslessNumber(value)){const n=Number(value.toString());if(!Number.isSafeInteger(n))throw Error('Square returned an unsafe financial number.');return n;}
 if(Array.isArray(value))return value.map(numbers);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,numbers(v)]));
 return value;
}
export function squareKey(purpose:string,id:string){return createHash('sha256').update(`maia:${purpose}:${id}`).digest('hex').slice(0,45);}
export function safeSquareInvoiceUrl(value:unknown,environment:'sandbox'|'production'=squareEnvironment()){try{const u=new URL(String(value));return u.protocol==='https:'&&(environment==='production'?['squareup.com','app.squareup.com']:['squareupsandbox.com','app.squareupsandbox.com']).includes(u.hostname)&&u.pathname.startsWith('/pay-invoice/')&&!u.port&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export class SquareFinanceClient extends SquareApiClient{
 async call<T>(path:string,body?:unknown,method?:'PUT'):Promise<T>{return numbers(await this.financialRequest(path,body,method)) as T;}
 async getInvoice(id:string){return (await this.call<{invoice:SquareInvoice}>(`/v2/invoices/${encodeURIComponent(id)}`)).invoice;}
 async getOrder(id:string){return (await this.call<{order:SquareOrder}>(`/v2/orders/${encodeURIComponent(id)}`)).order;}
 async getRefund(id:string){return (await this.call<{refund:SquareRefund}>(`/v2/refunds/${encodeURIComponent(id)}`)).refund;}
}
