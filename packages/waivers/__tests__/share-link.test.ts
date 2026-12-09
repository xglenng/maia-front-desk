import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {compactConsentToken,expandConsentToken,consentShareUrl} from '../share-link';
test('compact consent links preserve the entire assignment token and reject malformed values',()=>{
 for(let i=0;i<100;i++){const token=randomBytes(24).toString('hex');const short=compactConsentToken(token);assert.equal(short.length,32);assert.equal(expandConsentToken(short),token);}
 for(const bad of ['', 'a'.repeat(31),'a'.repeat(33),'!'.repeat(32),'../waiver'])assert.equal(expandConsentToken(bad),null);
 assert.throws(()=>compactConsentToken('not-a-token'));
});
test('native consent SMS uses configured branded origin; external forms keep their URL',t=>{
 const old=process.env.MAIA_INVOICE_PUBLIC_URL;process.env.MAIA_INVOICE_PUBLIC_URL='https://app.maia.gavakatasoftware.com';t.after(()=>{if(old===undefined)delete process.env.MAIA_INVOICE_PUBLIC_URL;else process.env.MAIA_INVOICE_PUBLIC_URL=old;});
 const token='ab'.repeat(24),link=consentShareUrl({provider:'MAIA'},token,'https://old.example/waiver');assert.equal(new URL(link).origin,'https://app.maia.gavakatasoftware.com');assert.equal(expandConsentToken(new URL(link).pathname.split('/').at(-1)!),token);
 assert.equal(consentShareUrl({provider:'JOTFORM'},token,'https://forms.example/test'),'https://forms.example/test');
});
