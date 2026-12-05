import test from 'node:test';
import assert from 'node:assert/strict';
import {assertSquarePaymentsEnabled,assertSquarePaymentSandbox} from './square-policy';
import {safeSquareInvoiceUrl} from './square-finance';
const live={MAIA_SQUARE_PAYMENTS_ENABLED:'true',SQUARE_ENVIRONMENT:'production',SQUARE_APPLICATION_ID:'sq0idp-synthetic',SQUARE_APPLICATION_SECRET:'synthetic',SQUARE_WEBHOOK_SIGNATURE_KEY:'synthetic',NEXT_PUBLIC_APP_URL:'https://maia.example',SQUARE_REDIRECT_URI:'https://maia.example/api/integrations/square/callback',SQUARE_WEBHOOK_NOTIFICATION_URL:'https://maia.example/api/payments/square/webhook'};
test('production Square requires explicit enablement, live app and matching HTTPS callbacks',()=>{
 assert.equal(assertSquarePaymentsEnabled(live),'production');
 for(const changes of [{MAIA_SQUARE_PAYMENTS_ENABLED:'false'},{SQUARE_APPLICATION_ID:'sandbox-synthetic'},{SQUARE_APPLICATION_SECRET:''},{SQUARE_WEBHOOK_SIGNATURE_KEY:''},{SQUARE_REDIRECT_URI:'https://foreign.example/callback'},{SQUARE_WEBHOOK_NOTIFICATION_URL:'https://foreign.example/api/payments/square/webhook'},{NEXT_PUBLIC_APP_URL:'http://maia.example'},{SQUARE_WEBHOOK_NOTIFICATION_URL:live.SQUARE_WEBHOOK_NOTIFICATION_URL+'?bad=1'}])assert.throws(()=>assertSquarePaymentsEnabled({...live,...changes}));
 assert.throws(()=>assertSquarePaymentSandbox(live));
 assert.throws(()=>assertSquarePaymentsEnabled({...live,SQUARE_ENVIRONMENT:'sandbox'}));
});
test('invoice payment URLs cannot cross production and sandbox',()=>{
 for(const host of ['squareup.com','app.squareup.com']){assert.ok(safeSquareInvoiceUrl(`https://${host}/pay-invoice/invtmp:synthetic`,'production'));assert.equal(safeSquareInvoiceUrl(`https://${host}/pay-invoice/invtmp:synthetic`,'sandbox'),null);}
 for(const host of ['squareupsandbox.com','app.squareupsandbox.com']){assert.ok(safeSquareInvoiceUrl(`https://${host}/pay-invoice/invtmp:synthetic`,'sandbox'));assert.equal(safeSquareInvoiceUrl(`https://${host}/pay-invoice/invtmp:synthetic`,'production'),null);}
 for(const url of ['https://app.squareup.com.evil.test/pay-invoice/x','http://app.squareup.com/pay-invoice/x','https://user:secret@app.squareup.com/pay-invoice/x','https://app.squareup.com/not-an-invoice'])assert.equal(safeSquareInvoiceUrl(url,'production'),null);
});
