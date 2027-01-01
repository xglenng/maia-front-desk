import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { db, pool } from '../../db/src';
import { organizations, availabilityRules } from '../../db/src/schema';
import { GET } from '../../../app/api/availability/route';

const org='11111111-1111-4111-8111-111111111111';
const artist='22222222-2222-4222-8222-222222222222';
test('availability endpoint uses authorized studio timezone and fails closed for invalid configuration', async t=>{
  let timezone='America/Denver';
  let signedIn=true;
  let selects=0;
  t.mock.method(pool,'query',async(sql:string)=>{
    if(sql.includes('studio_email_verifications'))return {rows:[],rowCount:0};
    if(sql.includes('FROM auth_sessions'))return {rows:signedIn?[{id:'owner',organization_id:org,role:'OWNER'}]:[],rowCount:signedIn?1:0};
    return {rows:[{id:artist}],rowCount:1};
  });
  t.mock.method(db,'select',(()=>{
    selects++;
    return {from:(table:unknown)=>({where:()=>{
      const rows=table===organizations?[{timezone}]:table===availabilityRules?[1,2,3,4,5].map(dayOfWeek=>({dayOfWeek,startMinute:540,endMinute:1020,active:true})):[];
      return Object.assign(Promise.resolve(rows),{limit:async()=>rows});
    }})};
  }) as never);
  const request=(tenant=org)=>new NextRequest(`http://localhost/api/availability?organizationId=${tenant}&artistId=${artist}&from=2027-01-04T07:00:00Z&to=2027-01-11T07:00:00Z&durationMinutes=60&slotIntervalMinutes=60`,{headers:{cookie:`inkflow_session=${'a'.repeat(64)}`}});
  const response=await GET(request(),undefined);
  assert.equal(response.status,200);
  const {slots}=await response.json();
  assert.equal(slots.length,40);
  assert.equal(slots[0].startsAt,'2027-01-04T16:00:00.000Z');
  assert.equal(slots.at(-1).startsAt,'2027-01-08T23:00:00.000Z');
  timezone='Invalid/Timezone';
  assert.equal((await GET(request(),undefined)).status,503);
  const before=selects;
  assert.equal((await GET(request(artist),undefined)).status,403);
  signedIn=false;
  assert.equal((await GET(request(),undefined)).status,401);
  assert.equal(selects,before);
});
