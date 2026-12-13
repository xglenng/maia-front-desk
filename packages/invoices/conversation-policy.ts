import {approvedQuoteDeposit} from '@/packages/inbox/quote-policy';
export function conversationInvoiceAmount(service:{name:string;basePriceCents:number|null;depositType:string;depositAmountCents:number|null;depositPercent:number|null},quotePrice?:number){
 const price=quotePrice??service.basePriceCents;
 if(price==null||!Number.isSafeInteger(price)||price<=0)throw Error('Save a positive service price or artist estimate first.');
 if(!['NONE','FIXED','PERCENT'].includes(service.depositType))throw Error('Correct the service deposit settings first.');
 const deposit=approvedQuoteDeposit(price,service);
 if(service.depositType!=='NONE'&&deposit<=0||deposit>price)throw Error('Correct the service deposit settings first.');
 return {priceCents:price,amountCents:deposit||price,depositRequired:deposit>0,lineName:`${service.name}${deposit?' deposit':''}`};
}
export function conversationInvoiceReply(name:string,cents:number,url:string,deposit:boolean){
 const amount=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
 return deposit?`A ${amount} deposit is required to confirm your appointment. Please pay here: ${url}`:`Here is your invoice for ${name}: ${amount}. Please pay here: ${url}`;
}
