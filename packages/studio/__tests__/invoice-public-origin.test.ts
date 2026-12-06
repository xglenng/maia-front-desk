import test from 'node:test';
import assert from 'node:assert/strict';
import {invoicePublicOrigin} from '@/packages/invoices/public-origin';
test('invoice branding uses a separate trusted origin without changing application callbacks',t=>{
 const names=['NEXT_PUBLIC_APP_URL','MAIA_INVOICE_PUBLIC_URL'];const prior=names.map(k=>process.env[k]);t.after(()=>names.forEach((k,i)=>{if(prior[i]===undefined)delete process.env[k];else process.env[k]=prior[i];}));
 process.env.NEXT_PUBLIC_APP_URL='https://internal.example';delete process.env.MAIA_INVOICE_PUBLIC_URL;
 assert.equal(invoicePublicOrigin(),'https://internal.example');
 process.env.MAIA_INVOICE_PUBLIC_URL='https://app.maia.example/';assert.equal(invoicePublicOrigin(),'https://app.maia.example');assert.equal(process.env.NEXT_PUBLIC_APP_URL,'https://internal.example');
 for(const url of ['http://external.example','javascript:alert(1)','https://user:secret@external.example','invalid']){process.env.MAIA_INVOICE_PUBLIC_URL=url;assert.throws(()=>invoicePublicOrigin());}
 process.env.MAIA_INVOICE_PUBLIC_URL='http://localhost:3217';assert.equal(invoicePublicOrigin(),'http://localhost:3217');
});
