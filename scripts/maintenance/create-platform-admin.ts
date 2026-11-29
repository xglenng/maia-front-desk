import {provisionPlatformAccount} from '../../packages/auth/platform-account.server';
import {pool} from '../../packages/db/src';
async function main(){try{
 const id=process.env.PLATFORM_ADMIN_PROVISION_ID;
 const email=process.env.PLATFORM_ADMIN_PROVISION_EMAIL;
 const name=process.env.PLATFORM_ADMIN_PROVISION_NAME;
 if(!id||!email||!name)throw Error('Set PLATFORM_ADMIN_PROVISION_ID, PLATFORM_ADMIN_PROVISION_EMAIL, and PLATFORM_ADMIN_PROVISION_NAME.');
 await provisionPlatformAccount(id,email,name);
 console.log('Platform-only account provisioned. Request a password-reset email to choose its password.');
}catch{console.error('Platform account provisioning failed; no credentials were printed.');process.exitCode=1;}finally{await pool.end();}
}
void main();
