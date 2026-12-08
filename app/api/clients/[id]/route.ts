import {NextRequest,NextResponse} from 'next/server';
import {identity,protectedRoute} from '@/packages/auth/server';
import {pool} from '@/packages/db/src';
import {artistClientsReady} from '@/packages/studio/artist-clients.server';
import {editClientInput} from '@/packages/studio/client-edit-input';
import {z} from 'zod';

async function access(request:NextRequest){
 const user=(await identity(request))!;
 const id=z.string().uuid().safeParse(request.nextUrl.pathname.split('/').pop());
 if(!id.success)return null;
 const ready=await artistClientsReady();
 const result=await pool.query(`SELECT c.id FROM clients c WHERE c.id=$1 AND c.organization_id=$2 AND ($3::boolean OR EXISTS(SELECT 1 FROM artists ar WHERE ar.organization_id=c.organization_id AND ar.user_id=$4 AND (${ready?'EXISTS(SELECT 1 FROM artist_clients ac WHERE ac.organization_id=c.organization_id AND ac.artist_id=ar.id AND ac.client_id=c.id) OR ':''}EXISTS(SELECT 1 FROM appointments a WHERE a.organization_id=c.organization_id AND a.artist_id=ar.id AND a.client_id=c.id) OR EXISTS(SELECT 1 FROM conversations v WHERE v.organization_id=c.organization_id AND v.artist_id=ar.id AND v.client_id=c.id AND v.channel<>'WEB_TEST') OR EXISTS(SELECT 1 FROM studio_invoices i WHERE i.organization_id=c.organization_id AND i.artist_id=ar.id AND i.client_id=c.id))))`,[id.data,user.organization_id,user.role==='OWNER',user.id]);
 return result.rowCount?{id:id.data,user}:null;
}
const fields='id,first_name AS "firstName",last_name AS "lastName",phone,email,notes,updated_at AS "updatedAt"';
async function get(request:NextRequest){
 const allowed=await access(request);if(!allowed)return NextResponse.json({error:'Client not found.'},{status:404});
 const result=await pool.query(`SELECT ${fields} FROM clients WHERE id=$1 AND organization_id=$2`,[allowed.id,allowed.user.organization_id]);
 return NextResponse.json({client:result.rows[0]},{headers:{'Cache-Control':'private, no-store'}});
}
async function patch(request:NextRequest){
 const allowed=await access(request);if(!allowed)return NextResponse.json({error:'Client not found.'},{status:404});
 const {organizationId:_organizationId,...body}=await request.json();
 const parsed=editClientInput.safeParse(body);
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||'Check client details.'},{status:400});
 const input=parsed.data,c=await pool.connect();
 try{
  await c.query('BEGIN');
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`client-create:${allowed.user.organization_id}`]);
  const prior=await c.query('SELECT phone,updated_at,first_name,notes FROM clients WHERE id=$1 AND organization_id=$2 FOR UPDATE',[allowed.id,allowed.user.organization_id]);
  if(!prior.rowCount){await c.query('ROLLBACK');return NextResponse.json({error:'Client not found.'},{status:404});}
  if(prior.rows[0].first_name==='Walk-in'&&prior.rows[0].notes==='Walk-in appointment - no contact follow-up'){await c.query('ROLLBACK');return NextResponse.json({error:'Edit the appointment contact instead of the shared walk-in client.'},{status:409});}
  if(new Date(prior.rows[0].updated_at).toISOString()!==input.updatedAt){await c.query('ROLLBACK');return NextResponse.json({error:'This client changed. Reload the editor before saving.'},{status:409});}
  if(input.phone){const duplicate=await c.query('SELECT id FROM clients WHERE organization_id=$1 AND phone=$2 AND id<>$3 LIMIT 1',[allowed.user.organization_id,input.phone,allowed.id]);if(duplicate.rowCount){await c.query('ROLLBACK');return NextResponse.json({error:'Another client already uses that phone number.'},{status:409});}}
  const phoneChanged=(prior.rows[0].phone||null)!==(input.phone||null);
  const result=await c.query(`UPDATE clients SET first_name=$1,last_name=$2,phone=$3,email=$4,notes=$5,updated_at=now(),sms_opt_in=CASE WHEN $6 THEN false ELSE sms_opt_in END,sms_consent_status=CASE WHEN $6 THEN 'NOT_REQUESTED' ELSE sms_consent_status END,sms_consent_captured_at=CASE WHEN $6 THEN NULL ELSE sms_consent_captured_at END,marketing_opt_in=CASE WHEN $6 THEN false ELSE marketing_opt_in END WHERE id=$7 AND organization_id=$8 RETURNING ${fields}`,[input.firstName,input.lastName||null,input.phone||null,input.email||null,input.notes||null,phoneChanged,allowed.id,allowed.user.organization_id]);
  await c.query('COMMIT');return NextResponse.json({client:result.rows[0],phoneChanged},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
export const GET=protectedRoute(get);
export const PATCH=protectedRoute(patch);
