import {emailOrigin} from './email-origin';
import {isPlanId} from '@/packages/billing/plans';
import 'server-only';
import {pool} from '@/packages/db/src';
import {digest,token} from './crypto';

export class EmailVerificationRequired extends Error {
  constructor(){super('Verify your studio owner email before starting a trial or activating messaging.');}
}
export async function studioEmailStatus(organizationId:string){
  const {rows}=await pool.query(`SELECT v.owner_id,v.verified_at,v.email,v.expires_at,v.token_hash,v.last_requested_at,u.email AS current_email,c.active
    FROM studio_email_verifications v LEFT JOIN users u ON u.id=v.owner_id AND u.organization_id=v.organization_id
    LEFT JOIN auth_credentials c ON c.user_id=u.id WHERE v.organization_id=$1`,[organizationId]);
  // Existing studios have no verification record and are deliberately grandfathered.
  const row=rows[0];return {required:Boolean(row),verified:!row||Boolean(row.verified_at&&row.active&&row.email===row.current_email?.trim().toLowerCase()),email:row?.current_email?.trim().toLowerCase()||null,linkActive:Boolean(row?.token_hash&&row.expires_at&&new Date(row.expires_at)>new Date()&&row.email===row.current_email?.trim().toLowerCase())};
}
export async function requireStudioEmailVerified(organizationId:string){
  if(!(await studioEmailStatus(organizationId)).verified)throw new EmailVerificationRequired();
}
export async function requestStudioEmailVerification(organizationId:string,ownerId:string,selection:{plan?:string;aiAddon?:boolean;onlyIfExpired?:boolean}={}){
  const origin=emailOrigin();
  if(origin.protocol!=='https:'||origin.username||origin.password||!process.env.RESEND_API_KEY||!process.env.AUTH_EMAIL_FROM)throw Error('Verification email is not configured');
  const config={origin:origin.origin,apiKey:process.env.RESEND_API_KEY,from:process.env.AUTH_EMAIL_FROM};
  if(process.env.MAIA_STAGING_ISOLATED==='1')throw Error('Verification email is disabled in isolated staging.');
  const raw=token(),hash=digest(raw);
  // Atomic cooldown prevents concurrent resend requests from generating duplicate emails.
  const {rows}=await pool.query(`UPDATE studio_email_verifications v SET email=lower(btrim(u.email)),verified_at=NULL,
    token_hash=$3,expires_at=now()+interval '30 minutes',last_requested_at=now()
    FROM users u JOIN auth_credentials c ON c.user_id=u.id
    WHERE v.organization_id=$1 AND v.owner_id=$2 AND u.id=v.owner_id AND u.organization_id=v.organization_id AND u.role='OWNER' AND c.active=true
      AND (v.verified_at IS NULL OR v.email<>lower(btrim(u.email)))
      AND (v.last_requested_at IS NULL OR v.last_requested_at<now()-interval '1 minute')
      AND (NOT $4::boolean OR v.token_hash IS NULL OR v.expires_at IS NULL OR v.expires_at<=now() OR v.email<>lower(btrim(u.email)))
    RETURNING v.email`,[organizationId,ownerId,hash,selection.onlyIfExpired===true]);
  if(!rows.length)return {sent:false};
  const query=new URLSearchParams({owner:ownerId,plan:isPlanId(selection.plan)?selection.plan:'starter',...(selection.aiAddon&&selection.plan!=='premium'?{ai:'1'}:{})});
  const url=`${config.origin}/verify-email?${query}#token=${raw}`;
  try{
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${config.apiKey}`,'Content-Type':'application/json','Idempotency-Key':`studio-email-verification/${hash}`},body:JSON.stringify({from:config.from,to:[rows[0].email],subject:'Verify your Maia studio email',text:`Verify your email to start your Maia trial and activate messaging:\n\n${url}\n\nThis link expires in 30 minutes and can be used once. If you did not create this studio, ignore this email.`}),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('Email provider rejected verification');
    return {sent:true,email:rows[0].email as string};
  }catch{
    // A timeout may still deliver; retaining the token makes that email usable.
    console.error('Studio verification email delivery failed');
    return {sent:false,deliveryFailed:true};
  }
}
export async function completeStudioEmailVerification(raw:string,session?:{ownerId:string;organizationId:string}){
  if(!/^[a-f0-9]{64}$/.test(raw))return false;
  const c=await pool.connect();try{await c.query('BEGIN');
  const {rows,rowCount}=await c.query(`UPDATE studio_email_verifications v SET verified_at=now(),token_hash=NULL,expires_at=NULL
    FROM users u JOIN auth_credentials c ON c.user_id=u.id
    WHERE v.token_hash=$1 AND v.expires_at>now() AND v.verified_at IS NULL
      AND u.id=v.owner_id AND u.organization_id=v.organization_id AND u.role='OWNER' AND c.active=true AND v.email=lower(btrim(u.email))
      AND ($2::uuid IS NULL OR (u.id=$2 AND v.organization_id=$3))
    RETURNING v.organization_id`,[digest(raw),session?.ownerId||null,session?.organizationId||null]);
  if(rowCount===1)await c.query(`UPDATE studio_trials SET started_at=now(),expires_at=now()+interval '30 days' WHERE organization_id=$1 AND started_at IS NULL`,[rows[0].organization_id]);
  await c.query('COMMIT');return rowCount===1;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}

export async function verificationRateLimited(scope:string,limit:number){
 const result=await pool.query(`INSERT INTO auth_login_attempts(key,attempts,reset_at) VALUES($1,1,now()+interval '1 hour')
 ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_login_attempts.reset_at<now() THEN 1 ELSE auth_login_attempts.attempts+1 END,
 reset_at=CASE WHEN auth_login_attempts.reset_at<now() THEN now()+interval '1 hour' ELSE auth_login_attempts.reset_at END RETURNING attempts`,[digest('studio-email-verification:'+scope)]);
 return Number(result.rows[0]?.attempts||0)>limit;
}

export async function verificationAccountMismatch(raw:string,current:{ownerId:string;organizationId:string}){
 if(!/^[a-f0-9]{64}$/.test(raw))return false;
 const {rows}=await pool.query(`SELECT 1 FROM studio_email_verifications v
 JOIN users u ON u.id=v.owner_id AND u.organization_id=v.organization_id
 JOIN auth_credentials c ON c.user_id=u.id
 WHERE v.token_hash=$1 AND v.expires_at>now() AND v.verified_at IS NULL
 AND c.active=true AND u.role='OWNER' AND v.email=lower(btrim(u.email))
 AND (v.owner_id<>$2 OR v.organization_id<>$3)`,[digest(raw),current.ownerId,current.organizationId]);
 return rows.length>0;
}
