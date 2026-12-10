import test from 'node:test';
import assert from 'node:assert/strict';
import {studioWebsiteUrl} from '../website-link';
test('studio preview uses the branded origin and preserves tenant slug and setup context',()=>{
 assert.equal(studioWebsiteUrl('https://app.maia.gavakatasoftware.com','embellished-studios',new URLSearchParams('from=studio&setupStep=review&next=https://evil.test')), 'https://app.maia.gavakatasoftware.com/a/embellished-studios?from=studio&setupStep=review');
 assert.equal(new URL(studioWebsiteUrl('http://localhost:3124','fixture')).origin,'http://localhost:3124');
 for(const origin of ['javascript:alert(1)','https://user:pass@example.test','http://example.test'])assert.throws(()=>studioWebsiteUrl(origin,'studio'));
 assert.equal(new URL(studioWebsiteUrl('https://example.test','../other')).pathname,'/a/..%2Fother');
});
