import 'server-only';
import {pool} from '@/packages/db/src';
import {digest,token} from '@/packages/auth/crypto';
import {isPlanId,type PlanId} from './plans';
import {trialGrant,type LocalTrial,type LocalGrant} from './trial-policy';
export async function localTrialStatus(organizationId:string):Promise<{trial:LocalTrial|null;grant:LocalGrant|null}>{
 const {rows}=await pool.query(`SELECT plan_id,ai_addon,started_at,expires_at,checkout_started_at FROM studio_trials WHERE organization_id=$1`,[organizationId]);
 const r=isPlanId(rows[0]?.plan_id)?rows[0]:null;const trial:LocalTrial|null=r?{planId:r.plan_id,aiAddon:r.ai_addon,startedAt:r.started_at?.toISOString()||null,expiresAt:r.expires_at?.toISOString()||null,checkoutStartedAt:r.checkout_started_at?.toISOString()||null}:null;
 const pilot=await pool.query(`SELECT plan_id,ai_addon,expires_at FROM studio_pilot_passes WHERE organization_id=$1 AND redeemed_at IS NOT NULL AND revoked_at IS NULL AND expires_at>now() ORDER BY expires_at DESC LIMIT 1`,[organizationId]);
 const p=isPlanId(pilot.rows[0]?.plan_id)?pilot.rows[0]:null;return {trial,grant:p?{source:'pilot',planId:p.plan_id,aiAddon:p.ai_addon,endsAt:p.expires_at.toISOString()}:trialGrant(trial)};
}
export class PilotPassError extends Error{constructor(message:string,public status=400){super(message);}}
export async function issuePilotPass(adminId:string,input:{organizationId:string;plan:PlanId;aiAddon:boolean;expiresAt:string}){
 const end=new Date(input.expiresAt);if(!isPlanId(input.plan)||input.plan==='premium'&&input.aiAddon||!Number.isFinite(+end)||+end<=Date.now()||+end>Date.now()+179*86400000)throw new PilotPassError('Choose a plan and an expiration within 179 days.');
 const code='MAIA-PILOT-'+token();
 const {rows}=await pool.query(`INSERT INTO studio_pilot_passes(organization_id,code_hash,plan_id,ai_addon,expires_at,created_by)
 SELECT organization_id,$2,$3,$4,$5,$6 FROM studio_trials WHERE organization_id=$1 RETURNING id,expires_at`,[input.organizationId,digest(code),input.plan,input.aiAddon,end,adminId]);
 if(!rows[0])throw new PilotPassError('This studio is not enrolled in the card-free trial program.',404);
 return {id:rows[0].id,code,expiresAt:rows[0].expires_at.toISOString()};
}
export async function redeemPilotPass(organizationId:string,ownerId:string,code:string){
 if(!/^MAIA-PILOT-[a-f0-9]{64}$/.test(code))throw new PilotPassError('This pilot pass is invalid, expired, or unavailable.');
 const c=await pool.connect();let committed=false;try{await c.query('BEGIN');
 const limit=await c.query(`INSERT INTO auth_login_attempts(key,attempts,reset_at) VALUES($1,1,now()+interval '1 hour') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_login_attempts.reset_at<now() THEN 1 ELSE auth_login_attempts.attempts+1 END,reset_at=CASE WHEN auth_login_attempts.reset_at<now() THEN now()+interval '1 hour' ELSE auth_login_attempts.reset_at END RETURNING attempts`,[digest('pilot-pass:'+organizationId)]);
 if(Number(limit.rows[0].attempts)>10){await c.query('COMMIT');committed=true;throw new PilotPassError('Too many attempts. Try again later.',429);}
 const {rows}=await c.query(`UPDATE studio_pilot_passes p SET redeemed_at=coalesce(p.redeemed_at,now()),redeemed_by=coalesce(p.redeemed_by,$2)
 FROM users u JOIN auth_credentials a ON a.user_id=u.id WHERE p.organization_id=$1 AND p.code_hash=$3 AND p.revoked_at IS NULL AND p.expires_at>now()
 AND u.id=$2 AND u.organization_id=p.organization_id AND u.role='OWNER' AND a.active=true AND (p.redeemed_by IS NULL OR p.redeemed_by=u.id)
 RETURNING p.id,p.plan_id,p.ai_addon,p.expires_at`,[organizationId,ownerId,digest(code)]);
 await c.query('COMMIT');committed=true;if(!rows[0])throw new PilotPassError('This pilot pass is invalid, expired, or unavailable.');return {expiresAt:rows[0].expires_at.toISOString()};
 }catch(e){if(!committed)await c.query('ROLLBACK');throw e;}finally{c.release();}
}
