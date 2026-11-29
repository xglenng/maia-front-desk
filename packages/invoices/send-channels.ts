export type InvoiceChannelResult={status:'SUBMITTED'|'FAILED'|'SKIPPED';message:string};
/** Each delivery is independent: one channel failing must not suppress the other. */
export async function sendInvoiceChannels(email:(()=>Promise<{message:string}>)|null,sms:()=>Promise<{message:string}>){
 const attempts=await Promise.allSettled([email?Promise.resolve().then(email):Promise.resolve({message:'No email address. Invoice delivery is by text only.'}),Promise.resolve().then(sms)]);
 const result=(attempt:PromiseSettledResult<{message:string}>):InvoiceChannelResult=>attempt.status==='fulfilled'?{status:'SUBMITTED',message:attempt.value.message}:{status:'FAILED',message:attempt.reason instanceof Error?attempt.reason.message:'Delivery could not be completed.'};
 return {email:email?result(attempts[0]):{status:'SKIPPED' as const,message:'No email address. Invoice delivery is by text only.'},sms:result(attempts[1])};
}
