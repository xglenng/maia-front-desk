import 'server-only';
import {pool} from '@/packages/db/src';
export async function reserveLogoPreview(organizationId:string,query=pool.query.bind(pool)){
 const result=await query(`INSERT INTO auth_login_attempts(key,attempts,reset_at)
 VALUES($1,1,now()+interval '24 hours') ON CONFLICT(key) DO UPDATE SET
 attempts=CASE WHEN auth_login_attempts.reset_at<=now() THEN 1 ELSE LEAST(auth_login_attempts.attempts+1,4) END,
 reset_at=CASE WHEN auth_login_attempts.reset_at<=now() THEN now()+interval '24 hours' ELSE auth_login_attempts.reset_at END
 RETURNING attempts`,['studio-logo-generation:'+organizationId]);
 return Number(result.rows[0]?.attempts??4)<=3;
}
