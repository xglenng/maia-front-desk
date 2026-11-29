// Credentials are read from an ignored mode-0600 file, never inherited from production.
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const {squareSandboxConfig}=require('./staging-config.cjs');
const config=squareSandboxConfig(fs.readFileSync(path.join(root,'.env.staging-square.local'),'utf8'));
const local=JSON.parse(fs.readFileSync(path.join(root,'.env.square-local.json'),'utf8'));
const db=new URL(local.DATABASE_URL);if(db.hostname!=='127.0.0.1'||db.pathname!='/maia_square_local')throw Error('Local database refused.');
const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',...config,...local,MAIA_SQUARE_DATABASE_HOST:'127.0.0.1',MAIA_SQUARE_STAGING_GUARD:'1',MAIA_STAGING_ISOLATED:'1',AI_PROVIDER:'mock',TWILIO_PROVISION_MODE:'mock',TWILIO_PORT_MODE:'mock',TWILIO_COMPLIANCE_MODE:'mock',TWILIO_ACCOUNT_CREATION_ENABLED:'false',MAIA_STRIPE_CONNECT_ENABLED:'false',MAIA_STRIPE_TERMINAL_ENABLED:'false',MAIA_BILLING_ENABLED:'false',NEXT_TELEMETRY_DISABLED:'1',__NEXT_PROCESSED_ENV:'true'};
const child=spawn(process.execPath,['--require',path.join(__dirname,'square-staging-guard.cjs'),path.join(root,'node_modules/next/dist/bin/next'),'start','--hostname','0.0.0.0','--port','3100'],{cwd:root,env,stdio:'inherit'});
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>child.kill(s));child.on('exit',code=>process.exit(code||0));
