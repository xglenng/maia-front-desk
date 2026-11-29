const HOST = 'switchyard.proxy.rlwy.net';
const PORT = '50219';
function stagingConfig(contents) {
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const match = line.match(/^DATABASE_URL\s*=\s*(.*?)\s*$/);
    if (!match || values.DATABASE_URL !== undefined) throw new Error('Staging file must contain exactly one DATABASE_URL and no other variables.');
    values.DATABASE_URL = match[1].replace(/^(['"])(.*)\1$/, '$2');
  }
  let url;
  try { url = new URL(values.DATABASE_URL); } catch { throw new Error('Staging DATABASE_URL is missing or invalid.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== HOST || url.port !== PORT ||
      !url.username || !url.password || url.pathname !== '/railway' || url.search || url.hash) {
    throw new Error('Database URL must target only the verified clean staging endpoint and railway database, without query options.');
  }
  return {DATABASE_URL: values.DATABASE_URL, MAIA_STAGING_ISOLATED: '1', AI_PROVIDER: 'mock',
    TWILIO_PROVISION_MODE: 'mock', TWILIO_PORT_MODE: 'mock', TWILIO_COMPLIANCE_MODE: 'mock', TWILIO_ACCOUNT_CREATION_ENABLED: 'false', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3100',
    NEXT_TELEMETRY_DISABLED: '1', __NEXT_PROCESSED_ENV: 'true'};
}
module.exports = {stagingConfig, HOST, PORT};
function squareSandboxConfig(contents) {
  const allowed = new Set(['SQUARE_APPLICATION_ID','SQUARE_APPLICATION_SECRET','SQUARE_LOCATION_ID','COMPLIANCE_ENCRYPTION_KEY','SQUARE_REDIRECT_URI','SQUARE_WEBHOOK_NOTIFICATION_URL','SQUARE_WEBHOOK_SIGNATURE_KEY']);
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const match = line.match(/^([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (!match || !allowed.has(match[1]) || values[match[1]] !== undefined) throw new Error('Invalid sandbox configuration.');
    values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  if (!values.SQUARE_APPLICATION_ID?.startsWith('sandbox-') || !values.SQUARE_APPLICATION_SECRET || Buffer.from(values.COMPLIANCE_ENCRYPTION_KEY || '', 'base64').length !== 32) throw new Error('Sandbox credentials and a dedicated encryption key are required.');
  const callback=values.SQUARE_REDIRECT_URI,notification=values.SQUARE_WEBHOOK_NOTIFICATION_URL;
  let origin;
  for(const [raw,expected] of [[callback,'/api/integrations/square/callback'],[notification,'/api/payments/square/webhook']]){
    if(!raw)continue;
    const url=new URL(raw);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!==expected)throw Error('A dedicated HTTPS sandbox callback is required.');
    if(origin&&origin!==url.origin)throw Error('Sandbox callback and webhook must use the same origin.');
    origin=url.origin;
  }
  return {...values,...(origin?{NEXT_PUBLIC_APP_URL:origin}:{}),SQUARE_ENVIRONMENT:'sandbox',MAIA_STAGING_SQUARE_SANDBOX:'1',MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED:'true'};
}
module.exports.squareSandboxConfig = squareSandboxConfig;
function stripeSandboxConfig(contents) {
  const values={};
  for(const line of contents.split(/\r?\n/)){
    if(!line.trim()||line.trim().startsWith('#'))continue;
    const match=line.match(/^([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if(!match||!['STRIPE_SECRET_KEY','STRIPE_CONNECT_WEBHOOK_SECRET','STRIPE_PUBLISHABLE_KEY'].includes(match[1])||values[match[1]]!==undefined)throw new Error('Invalid Stripe sandbox configuration.');
    values[match[1]]=match[2].replace(/^(['"])(.*)\1$/,'$2');
  }
  if(!/^sk_test_[A-Za-z0-9]+$/.test(values.STRIPE_SECRET_KEY||''))throw new Error('A Stripe test secret key is required.');
  if(values.STRIPE_CONNECT_WEBHOOK_SECRET&&!/^whsec_[A-Za-z0-9]+$/.test(values.STRIPE_CONNECT_WEBHOOK_SECRET))throw new Error('Invalid Stripe test webhook secret.');
  if(values.STRIPE_PUBLISHABLE_KEY&&!/^pk_test_[A-Za-z0-9]+$/.test(values.STRIPE_PUBLISHABLE_KEY))throw new Error('Invalid Stripe test publishable key.');
  return {...values,MAIA_STAGING_STRIPE_SANDBOX:'1',MAIA_STRIPE_CONNECT_ENABLED:'true'};
}
module.exports.stripeSandboxConfig=stripeSandboxConfig;
