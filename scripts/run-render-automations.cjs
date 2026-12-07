// Render cron entry point. Never log secrets, response bodies, URLs, or customer data.
const networkCodes=new Set(['ECONNRESET','ECONNREFUSED','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
const statusesAllowed=new Set(['PENDING','PROCESSING','SENDING','RETRY','COMPLETED','FAILED','DELIVERY_UNKNOWN','CANCELLED']);
const descriptions={CONFIG_MISSING:'AUTOMATION_CRON_SECRET is required',REQUEST_FAILED:'Automation request failed',TIMEOUT:'Automation request timed out',ABORTED:'Automation request aborted',HTTP_ERROR:'Automation endpoint returned an unsuccessful HTTP status',INVALID_JSON:'Automation response was not valid JSON',INVALID_RESPONSE:'Invalid automation response'};
class CronFailure extends Error{
 constructor(code,stage,fields={}){super(descriptions[code]);this.code=code;this.stage=stage;this.httpStatus=fields.httpStatus;this.networkCode=fields.networkCode;}
}
function transportFailure(error,stage){
 // Node fetch wraps socket/DNS errors in cause (sometimes AggregateError).
 const queue=[error],seen=new Set();let code;
 for(let i=0;i<queue.length&&i<8;i++){
  const e=queue[i];if(!e||typeof e!=='object'||seen.has(e))continue;seen.add(e);
  if(e.name==='TimeoutError')return new CronFailure('TIMEOUT',stage);
  if(e.name==='AbortError')return new CronFailure('ABORTED',stage);
  if(networkCodes.has(e.code))code??=e.code;
  if(e.cause)queue.push(e.cause);if(Array.isArray(e.errors))queue.push(...e.errors.slice(0,4));
 }
 return new CronFailure(code?.includes('TIMEOUT')||code==='ETIMEDOUT'?'TIMEOUT':'REQUEST_FAILED',stage,{networkCode:code});
}
function failureLog(error){
 if(!(error instanceof CronFailure))return {event:'automation_cron_failed',code:'UNEXPECTED_ERROR',stage:'runner'};
 return {event:'automation_cron_failed',code:error.code,stage:error.stage,...(Number.isInteger(error.httpStatus)&&error.httpStatus>=100&&error.httpStatus<=599?{httpStatus:error.httpStatus}:{}),...(networkCodes.has(error.networkCode)?{networkCode:error.networkCode}:{})};
}
async function run({env=process.env,fetchImpl=fetch}={}){
 if(!env.AUTOMATION_CRON_SECRET)throw new CronFailure('CONFIG_MISSING','configuration');
 let response;
 try{response=await fetchImpl('https://maia-production-preview.onrender.com/api/automations/run',{
  method:'POST',headers:{authorization:`Bearer ${env.AUTOMATION_CRON_SECRET}`},signal:AbortSignal.timeout(240000),redirect:'error',
 });}catch(error){throw transportFailure(error,'request');}
 if(!response.ok)throw new CronFailure('HTTP_ERROR','response',{httpStatus:response.status});
 let result;
 try{result=await response.json();}catch(error){
  if(error instanceof SyntaxError)throw new CronFailure('INVALID_JSON','response_body');
  throw transportFailure(error,'response_body');
 }
 if(!result||!Number.isInteger(result.processed)||result.processed<0||!Array.isArray(result.results))throw new CronFailure('INVALID_RESPONSE','response_validation');
 const statuses={};
 for(const item of result.results){const status=statusesAllowed.has(item?.status)?item.status:'UNKNOWN';statuses[status]=(statuses[status]||0)+1;}
 return {processed:result.processed,statuses};
}
async function main({env=process.env,fetchImpl=fetch,stdout=console.log,stderr=console.error}={}){
 try{stdout(JSON.stringify(await run({env,fetchImpl})));return 0;}
 catch(error){stderr(JSON.stringify(failureLog(error)));return 1;}
}
module.exports={run,main,failureLog};
if(require.main===module)main().then(code=>{process.exitCode=code;});
