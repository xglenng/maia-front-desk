import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {shortInvoiceToken,shortInvoiceId,validShortInvoiceToken} from '@/packages/invoices/short-share-token';
test('short invoice links authenticate tenant, invoice and payment reference with a 128-bit tag',t=>{
 const prior=process.env.COMPLIANCE_ENCRYPTION_KEY;process.env.COMPLIANCE_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');t.after(()=>{if(prior===undefined)delete process.env.COMPLIANCE_ENCRYPTION_KEY;else process.env.COMPLIANCE_ENCRYPTION_KEY=prior;});
 const row={id:randomUUID(),organizationId:randomUUID(),hostedUrl:'https://invoice.stripe.com/i/synthetic',paymentProcessor:'STRIPE'};
 const token=shortInvoiceToken(row);assert.equal(token.length,43);assert.equal(shortInvoiceId(token),row.id);assert.equal(validShortInvoiceToken(token,row),true);assert.equal(shortInvoiceToken(row),token);
 for(const change of [{id:randomUUID()},{organizationId:randomUUID()},{hostedUrl:'https://invoice.stripe.com/i/changed'}])assert.equal(validShortInvoiceToken(token,{...row,...change}),false);
 const changed=Buffer.from(token,'base64url');changed[31]^=1;assert.equal(validShortInvoiceToken(changed.toString('base64url'),row),false);
 for(const invalid of ['',token+'x','x'+token,token.slice(0,-1)+'=','.'.repeat(43)])assert.equal(shortInvoiceId(invalid),null);
 assert.throws(()=>shortInvoiceToken({...row,hostedUrl:'https://evil.test'}));
 process.env.COMPLIANCE_ENCRYPTION_KEY=Buffer.alloc(32,8).toString('base64');assert.equal(validShortInvoiceToken(token,row),false);
});
