const test=require('node:test');const assert=require('node:assert/strict');const {run,main,failureLog}=require('./run-render-automations.cjs');
test('cron posts once to the fixed deployment and returns aggregate status only',async()=>{
 let calls=0;
 const result=await run({env:{AUTOMATION_CRON_SECRET:'synthetic-only'},fetchImpl:async(url,options)=>{
  calls++;assert.equal(url,'https://maia-production-preview.onrender.com/api/automations/run');assert.equal(options.method,'POST');assert.equal(options.redirect,'error');assert.equal(options.headers.authorization,'Bearer synthetic-only');
  return {ok:true,json:async()=>({processed:2,results:[{id:'private-id',status:'COMPLETED'},{status:'CANCELLED'}]})};
 }});
 assert.equal(calls,1);assert.deepEqual(result,{processed:2,statuses:{COMPLETED:1,CANCELLED:1}});
});
test('cron fails closed without a secret or on unsuccessful/invalid responses',async()=>{
 await assert.rejects(run({env:{},fetchImpl:()=>{throw Error('Must not call')}}),/required/);
 await assert.rejects(run({env:{AUTOMATION_CRON_SECRET:'synthetic-only'},fetchImpl:async()=>({ok:false,status:401})}),error=>error.code==='HTTP_ERROR'&&error.httpStatus===401);
 await assert.rejects(run({env:{AUTOMATION_CRON_SECRET:'synthetic-only'},fetchImpl:async()=>({ok:true,json:async()=>({})})}),/Invalid automation response/);
});

test('safe failure codes cover network causes, timeouts, HTTP, JSON and schema errors',async()=>{
 const env={AUTOMATION_CRON_SECRET:'synthetic-private-secret'};
 const cases=[
  [async()=>{throw Object.assign(new Error('private token and customer details'),{cause:{code:'ENOTFOUND',hostname:'private-host'}});},{code:'REQUEST_FAILED',stage:'request',networkCode:'ENOTFOUND'}],
  [async()=>{throw new AggregateError([Object.assign(new Error('private socket'),{code:'ECONNRESET'})],'private aggregate');},{code:'REQUEST_FAILED',stage:'request',networkCode:'ECONNRESET'}],
  [async()=>{throw Object.assign(new Error('private timeout'),{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}});},{code:'TIMEOUT',stage:'request',networkCode:'UND_ERR_CONNECT_TIMEOUT'}],
  [async()=>{throw new DOMException('private timeout','TimeoutError');},{code:'TIMEOUT',stage:'request'}],
  [async()=>{throw new DOMException('private abort','AbortError');},{code:'ABORTED',stage:'request'}],
  [async()=>({ok:false,status:503,json:()=>{throw Error('Must not read response body');}}),{code:'HTTP_ERROR',stage:'response',httpStatus:503}],
  [async()=>({ok:true,json:()=>{throw new SyntaxError('private response JSON');}}),{code:'INVALID_JSON',stage:'response_body'}],
  [async()=>({ok:true,json:()=>{throw Object.assign(new Error('private read failure'),{cause:{code:'UND_ERR_SOCKET'}});}}),{code:'REQUEST_FAILED',stage:'response_body',networkCode:'UND_ERR_SOCKET'}],
  [async()=>({ok:true,json:async()=>({processed:-1,results:[],secret:'private'})}),{code:'INVALID_RESPONSE',stage:'response_validation'}],
 ];
 for(const [fetchImpl,expected] of cases){let calls=0;const out=[],errors=[];const exit=await main({env,fetchImpl:(...args)=>{calls++;return fetchImpl(...args);},stdout:s=>out.push(s),stderr:s=>errors.push(s)});assert.equal(exit,1);assert.equal(calls,1,'POST must never automatically retry');assert.deepEqual(out,[]);assert.equal(errors.length,1);assert.deepEqual(JSON.parse(errors[0]),{event:'automation_cron_failed',...expected});assert.ok(!errors[0].includes('private'));}
});
test('configuration failure makes no request and arbitrary exception fields never leak',async()=>{
 let calls=0;const lines=[];assert.equal(await main({env:{},fetchImpl:async()=>{calls++;},stderr:s=>lines.push(s)}),1);assert.equal(calls,0);assert.deepEqual(JSON.parse(lines[0]),{event:'automation_cron_failed',code:'CONFIG_MISSING',stage:'configuration'});
 assert.deepEqual(failureLog(Object.assign(Error('Bearer secret; customer phone'),{code:'ENOTFOUND',stage:'secret',httpStatus:401})),{event:'automation_cron_failed',code:'UNEXPECTED_ERROR',stage:'runner'});
});
test('success output remains aggregate-only even with untrusted status fields',async()=>{
 const lines=[];let calls=0;const exit=await main({env:{AUTOMATION_CRON_SECRET:'synthetic'},fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({processed:3,results:[{status:'COMPLETED',id:'private-id'},{status:'customer@example.test'},{status:'__proto__'}],token:'private-token'})};},stdout:s=>lines.push(s),stderr:()=>assert.fail('Must not log an error')});
 assert.equal(exit,0);assert.equal(calls,1);assert.deepEqual(JSON.parse(lines[0]),{processed:3,statuses:{COMPLETED:1,UNKNOWN:2}});
});
test('unknown and cyclic nested errors are bounded and sanitized',async()=>{
 const error=Object.assign(Error('private details'),{code:'PRIVATE_TOKEN'});error.cause=error;
 await assert.rejects(run({env:{AUTOMATION_CRON_SECRET:'synthetic'},fetchImpl:async()=>{throw error;}}),e=>{assert.deepEqual(failureLog(e),{event:'automation_cron_failed',code:'REQUEST_FAILED',stage:'request'});return true;});
});
