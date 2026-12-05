// Defense in depth for synthetic Square staging; not an OS security boundary.
const net = require('node:net');
function validate(env) {
  const db = new URL(env.DATABASE_URL || '');
  if (env.MAIA_STAGING_ISOLATED !== '1' || env.SQUARE_ENVIRONMENT !== 'sandbox' || !env.SQUARE_APPLICATION_ID?.startsWith('sandbox-') ||
      !['postgres:', 'postgresql:'].includes(db.protocol) || !['/maia_square_staging','/maia_square_local'].includes(db.pathname) ||
      !env.MAIA_SQUARE_DATABASE_HOST || db.hostname !== env.MAIA_SQUARE_DATABASE_HOST || db.search || db.hash || !db.username || !db.password ||
      (env.RENDER_SERVICE_ID && env.RENDER_SERVICE_ID !== 'srv-dbd3h6m7bikc73aeau40')) throw Error('Square staging isolation configuration refused.');
  const stripeSandbox = env.MAIA_STAGING_STRIPE_SANDBOX === '1';
  if (stripeSandbox && (!/^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY || '') || env.MAIA_STRIPE_CONNECT_ENABLED !== 'true')) throw Error('Stripe sandbox credentials required.');
  for (const key of Object.keys(env)) {
    if (stripeSandbox && key === 'STRIPE_SECRET_KEY') continue;
    if (stripeSandbox && key === 'STRIPE_COUNTER_WEBHOOK_SECRET' && /^whsec_[A-Za-z0-9]+$/.test(env[key] || '')) continue;
    if (/^(STRIPE_.*KEY|OPENAI_API_KEY|RESEND_API_KEY|TWILIO_.*(TOKEN|SECRET|SID)|META_.*TOKEN|GOOGLE_.*SECRET)$/.test(key) && env[key]) throw Error('Non-sandbox provider credential refused.');
  }
  if (env.AI_PROVIDER !== 'mock' || env.TWILIO_PROVISION_MODE !== 'mock' || env.MAIA_STRIPE_CONNECT_ENABLED !== (stripeSandbox ? 'true' : 'false')) throw Error('Staging provider modes refused.');
  return db;
}
function install(env=process.env) {
  const db=validate(env);
  const allowed=(host,port)=>['127.0.0.1','localhost','::1'].includes(host) || host===db.hostname && String(port)===String(db.port||5432) || (host==='connect.squareupsandbox.com' || env.MAIA_STAGING_STRIPE_SANDBOX==='1' && host==='api.stripe.com') && String(port)==='443';
  const connect=net.Socket.prototype.connect;
  net.Socket.prototype.connect=function(...args){let first=args[0];if(Array.isArray(first))first=first[0];const o=typeof first==='object'?first:{port:first,host:typeof args[1]==='string'?args[1]:'localhost'};if(o.path||!allowed(o.host||o.hostname||'localhost',o.port))throw Error('Square staging blocked outbound socket.');return connect.apply(this,args);};
  const fetch=globalThis.fetch;
  globalThis.fetch=function(input,init){const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!allowed(u.hostname,u.port||(u.protocol==='https:'?443:80)))throw Error('Square staging blocked outbound HTTP.');return fetch(input,{...init,redirect:'error'});};
  require('node:module').syncBuiltinESMExports();
}
module.exports={validate,install};
if(process.env.MAIA_SQUARE_STAGING_GUARD==='1')install();
