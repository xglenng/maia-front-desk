import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {pool} from '@/packages/db/src';
import {hashPassword} from './crypto';
import {platformAdmin} from '@/packages/usage/metrics';

// Operator-only entry point; never exposed as a public signup action.
export async function provisionPlatformAccount(id:string,email:string,name:string){
 z.string().uuid().parse(id);
 email=z.string().email().max(254).parse(email.trim().toLowerCase());
 name=z.string().trim().min(1).max(160).parse(name);
 if(!platformAdmin(id))throw Error('Configure the exact platform account ID first.');
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['platform-account:'+email]);
  const found=await client.query('SELECT id,email,role,organization_id FROM users WHERE lower(btrim(email))=$1 OR id=$2 FOR UPDATE',[email,id]);
  if(found.rows.length){
   const row=found.rows[0];
   if(found.rows.length!==1||row.id!==id||row.email.trim().toLowerCase()!==email||row.role!=='PLATFORM_ADMIN'||row.organization_id!==null)throw Error('Existing account does not match platform-only provisioning.');
   await client.query('COMMIT');return row.id as string;
  }
  await client.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,NULL,$2,$3,'PLATFORM_ADMIN')",[id,email,name]);
  // No usable password is distributed. The owner chooses one through the
  // existing single-use, expiring password-reset email flow.
  await client.query('INSERT INTO auth_credentials(user_id,password_hash,active) VALUES($1,$2,true)',[id,hashPassword(randomBytes(48).toString('base64url'))]);
  await client.query('COMMIT');return id;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
