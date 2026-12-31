import {readOnlyStudioApi} from '@/packages/billing/access-policy';
import {requireStudioAccess,StudioAccessRequired,setupApi} from '@/packages/billing/access.server';
import {verificationRequiredForRoute} from './email-verification-policy';
import {requireStudioEmailVerified,EmailVerificationRequired} from './email-verification.server';
import {studioFeatures} from '@/packages/billing/features.server';
import {paidConsentMutation,paidAiMutation} from '@/packages/billing/route-features';
import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/packages/db/src';
import { digest } from './crypto';
import {platformAdmin} from '@/packages/usage/metrics';
import { readWaiver } from './waiver-token';
import {canManageStudioSettings,sharedStudioSettingsPath} from './settings-policy';

export const cookieName = 'inkflow_session';
export type Identity = { id: string; organization_id: string; role: string; name: string; email: string };
export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return false;

  const allowedOrigins = new Set([new URL(req.url).origin]);
  // Render can present the service URL here even when the browser uses the custom domain.
  if (process.env.NODE_ENV === 'production') allowedOrigins.add('https://app.maiabooking.com');
  for (const configured of (process.env.MAIA_ADDITIONAL_APP_ORIGINS || '').split(',')) {
    const value = configured.trim();
    if (value) allowedOrigins.add(value);
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      allowedOrigins.add(new URL(process.env.NEXT_PUBLIC_APP_URL).origin);
    } catch {
      return false;
    }
  }

  return allowedOrigins.has(origin);
}
export async function identity(req: NextRequest, allowPlatformAccount = false): Promise<Identity | null> {
  const raw = req.cookies.get(cookieName)?.value;
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  const result = await pool.query(`SELECT u.id,coalesce(u.organization_id::text,'') AS organization_id,u.role,u.name,u.email,o.slug AS organization_slug FROM auth_sessions s
    JOIN users u ON u.id=s.user_id LEFT JOIN organizations o ON o.id=u.organization_id JOIN auth_credentials c ON c.user_id=u.id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND c.active=true`, [digest(raw)]);
  const user=result.rows[0];
  if(!user)return null;
  // Only platform/session entry points may resolve a tenantless admin. All
  // existing studio APIs fail closed, even if given an arbitrary tenant ID.
  if(user.role==='PLATFORM_ADMIN')return allowPlatformAccount&&user.organization_id===''&&platformAdmin(user.id)?user:null;
  return user.organization_id?user:null;
}
export function permitted(user: Identity, org: string, owner: boolean) {
  return user.organization_id === org && (owner ? user.role === 'OWNER' : ['OWNER','ARTIST'].includes(user.role));
}

// Artist-scoped references require the user's assigned artist profile, not
// merely membership in the same studio. Owners retain studio-wide access.
export async function assignedArtistReference(user:Identity,key:string,id:string) {
  if(user.role==='OWNER')return true;
  if(user.role!=='ARTIST')return false;
  if(key==='artistId') {
    const found=await pool.query('SELECT id FROM artists WHERE id=$1 AND organization_id=$2 AND user_id=$3',[id,user.organization_id,user.id]);
    return Boolean(found.rowCount);
  }
  const scopedTables:Record<string,string>={appointmentId:'appointments',conversationId:'conversations',serviceId:'services'};
  const table=scopedTables[key];
  if(!table)return true; // Shared studio records retain their existing policy.
  const found=await pool.query(`SELECT r.id FROM ${table} r JOIN artists a ON a.id=r.artist_id AND a.organization_id=r.organization_id
    WHERE r.id=$1 AND r.organization_id=$2 AND a.user_id=$3`,[id,user.organization_id,user.id]);
  return Boolean(found.rowCount);
}

// All browser API handlers enter here before reading or mutating tenant records.
export function protectedRoute<C>(handler: (req: NextRequest, context: C) => Promise<Response>, owner = false, sharedSettings = false) {
  return async (req: NextRequest, context: C): Promise<Response> => {
    try {
      const waiverPath = new URL(req.url).pathname;
      const waiverToken = req.headers.get('x-waiver-token') || new URL(req.url).searchParams.get('access');
      if (waiverToken && ((waiverPath==='/api/waivers' && req.method==='GET') || (waiverPath==='/api/waivers/sign' && req.method==='POST'))) {
        const access=readWaiver(waiverToken);
        if(!access)return NextResponse.json({error:'Invalid or expired waiver link'},{status:403});
        const values=req.method==='GET'?Object.fromEntries(new URL(req.url).searchParams):await req.clone().json();
        if(['organizationId','appointmentId','clientId','waiverTemplateId'].some(k=>values[k]!==access[k as keyof typeof access]))return NextResponse.json({error:'Invalid waiver scope'},{status:403});
        return handler(req,context);
      }
      const user = await identity(req);
      if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
      if (!['GET','HEAD'].includes(req.method) && !sameOrigin(req)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
      const url = new URL(req.url);
      const settingsAccess=sharedSettings&&sharedStudioSettingsPath(url.pathname)&&canManageStudioSettings(user.role);
      const ownerRequired=owner&&!settingsAccess;
      if (user.role === 'ARTIST' && !settingsAccess && !['GET','HEAD'].includes(req.method)) {
        const supervised = await pool.query('SELECT requires_supervisor_approval FROM artists WHERE organization_id=$1 AND user_id=$2 AND requires_supervisor_approval=true LIMIT 1', [user.organization_id, user.id]);
        const draftOrControl = /^\/api\/inbox\/[a-f0-9-]{36}(?:\/draft)?$/.test(url.pathname);
        if (supervised.rows[0]?.requires_supervisor_approval === true && !draftOrControl && url.pathname !== '/api/ai/chat' && url.pathname !== '/api/request-notifications') return NextResponse.json({ error: 'Owner approval is required for this action. Submit a draft for review.' }, { status: 403 });
      }

      const body = ['GET','HEAD','DELETE'].includes(req.method) ? {} : await req.clone().json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Invalid request'}, {status:400});
      for (const org of [url.searchParams.get('organizationId'), body.organizationId]) {
        if (org && !permitted(user, org, ownerRequired)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!permitted(user, user.organization_id, ownerRequired)) return NextResponse.json({error:'Owner access required'}, {status:403});
      const tables: Record<string,string> = { artistId:'artists',clientId:'clients',appointmentId:'appointments',conversationId:'conversations',serviceId:'services',waiverTemplateId:'waiver_templates' };
      const references = [...Object.entries(body), ...url.searchParams.entries()];
      const pathId = url.pathname.match(/^\/api\/appointments\/([^/]+)(?:\/deposit)?$/)?.[1];
      if (pathId) references.push(['appointmentId',pathId]);
      const servicePathId = url.pathname.match(/^\/api\/services\/([^/]+)$/)?.[1];
      if (servicePathId && !['import','square'].includes(servicePathId)) references.push(['serviceId',servicePathId]);
      for (const [key,id] of references) {
        if (!tables[key] || id == null || id === '') continue;
        if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return NextResponse.json({error:'Invalid record ID'}, {status:400});
        const found = await pool.query(`SELECT id FROM ${tables[key]} WHERE id=$1 AND organization_id=$2`, [id,user.organization_id]);
        if (!found.rowCount || (!settingsAccess&&!await assignedArtistReference(user,key,id))) return NextResponse.json({error:'Record not found'}, {status:404});
      }
      if(!setupApi(url.pathname)){try{await requireStudioAccess(user.organization_id);}catch(e){if(!(e instanceof StudioAccessRequired&&e.access.readOnly&&readOnlyStudioApi(url.pathname,req.method)))throw e;}}
      if(verificationRequiredForRoute(url.pathname,req.method))await requireStudioEmailVerified(user.organization_id);
      const paidFeature=paidConsentMutation(url.pathname,req.method)?'consentForms':paidAiMutation(url.pathname,req.method)?'aiReplies':null;
      if(paidFeature&&!(await studioFeatures(user.organization_id))[paidFeature])return NextResponse.json({error:paidFeature==='consentForms'?'Consent forms require Professional or Premium.':'AI replies require Premium.',upgradeUrl:'/settings/billing'},{status:403});
      url.searchParams.set('organizationId', user.organization_id);
      if (!['GET','HEAD','DELETE'].includes(req.method)) body.organizationId = user.organization_id;
      const next = new NextRequest(url, {method:req.method, headers:req.headers, ...(!['GET','HEAD','DELETE'].includes(req.method) ? {body:JSON.stringify(body)} : {})});
      const response = await handler(next, context);
      // Do not serialize encrypted credentials through legacy compliance endpoints.
      if (url.pathname.startsWith('/api/compliance') && response.headers.get('content-type')?.includes('application/json')) {
        const value = await response.json();
        const cleaned = JSON.parse(JSON.stringify(value, (key,v) => key === 'businessRegistrationNumberEncrypted' ? undefined : v));
        return NextResponse.json(cleaned, {status:response.status,headers:{'Cache-Control':'no-store'}});
      }
      response.headers.set('Cache-Control','no-store');
      return response;
    } catch (e) {
      if(e instanceof StudioAccessRequired)return NextResponse.json({error:e.message,access:e.access},{status:e.access.state==='unavailable'?503:403,headers:{'Cache-Control':'no-store'}});
      if(e instanceof EmailVerificationRequired)return NextResponse.json({error:e.message,verificationUrl:'/verify-email'},{status:403,headers:{'Cache-Control':'no-store'}});
      return NextResponse.json({error:e instanceof SyntaxError ? 'Invalid JSON' : 'Request failed'}, {status:e instanceof SyntaxError ? 400 : 500});
    }
  };
}

// Multipart uploads cannot use protectedRoute because that guard intentionally
// normalizes JSON bodies. This variant performs the same owner, tenant, and
// same-origin checks without attempting to serialize an uploaded document.
export function protectedFormRoute<C>(handler: (req: NextRequest, context: C) => Promise<Response>, owner = false, sharedSettings = false) {
  return async (req: NextRequest, context: C): Promise<Response> => {
    try {
      const user = await identity(req);
      if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
      if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
      const ownerRequired=owner&&!(sharedSettings&&sharedStudioSettingsPath(new URL(req.url).pathname)&&canManageStudioSettings(user.role));
      if (!permitted(user, user.organization_id, ownerRequired)) return NextResponse.json({ error: 'Owner access required' }, { status: 403 });
      await requireStudioAccess(user.organization_id);
      const form = await req.clone().formData();
      const organizationId = form.get('organizationId');
      if (typeof organizationId !== 'string' || !permitted(user, organizationId, ownerRequired)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      const artistId = form.get('artistId');
      if (typeof artistId !== 'string' || !/^[a-f0-9-]{36}$/i.test(artistId)) return NextResponse.json({ error: 'Invalid artist ID' }, { status: 400 });
      const found = await pool.query('SELECT id FROM artists WHERE id=$1 AND organization_id=$2', [artistId, user.organization_id]);
      if (!found.rowCount) return NextResponse.json({ error: 'Artist not found' }, { status: 404 });
      const response = await handler(req, context);
      response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch (error) {
      if(error instanceof StudioAccessRequired)return NextResponse.json({error:error.message,access:error.access},{status:error.access.state==='unavailable'?503:403,headers:{'Cache-Control':'no-store'}});
      console.error(error);
      return NextResponse.json({ error: 'Request failed' }, { status: 500 });
    }
  };
}

// Opt-in per configuration endpoint; never changes the session role or the
// authorization of transaction, banking, invitation, messaging, or booking APIs.
export function protectedSettingsRoute<C>(handler:(req:NextRequest,context:C)=>Promise<Response>, owner=true){
 return protectedRoute(handler,owner,true);
}
export function protectedSettingsFormRoute<C>(handler:(req:NextRequest,context:C)=>Promise<Response>, owner=true){
 return protectedFormRoute(handler,owner,true);
}

// Provider OAuth callbacks also resolve the artist against the authenticated tenant.
export async function settingsArtistReference(user:Identity,key:string,id:string){
 if(!canManageStudioSettings(user.role)||key!=='artistId')return false;
 const found=await pool.query('SELECT id FROM artists WHERE id=$1 AND organization_id=$2',[id,user.organization_id]);
 return Boolean(found.rowCount);
}
