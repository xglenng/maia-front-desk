import test from 'node:test';
import assert from 'node:assert/strict';
import { consentPrefill } from '../prefill';
import { buildConsentStarter } from '../consent-starters';
const definition=buildConsentStarter('TATTOO','Studio','Val').definition;
const input={client:{firstName:'Alex',lastName:'Sample',phone:'+15555550123',email:'alex@example.test',dateOfBirth:'1990-01-02'},startsAt:new Date('2026-12-09T19:00:00Z'),endsAt:new Date('2026-12-09T20:30:00Z'),timezone:'America/Denver',artistName:'Val',serviceName:'Small Tattoo'};
test('consent prefill uses saved facts and the appointment timezone without filling agreements or signatures',()=>{
 const result=consentPrefill(definition,input);
 assert.deepEqual(result.answers,{client_name:'Alex Sample',date_of_birth:'1990-01-02',phone:'+15555550123',email:'alex@example.test',appointment_date:'2026-12-09'});
 assert.match(result.appointment.displayTime,/12:00 PM MST.*1:30 PM MST/);
 assert.equal(result.appointment.artistName,'Val');
 for (const key of ['address','adult','photo_id','body_location','procedure_description']) assert.equal(key in result.answers,false);
});
test('prefill exposes only declared matching field IDs and types; it never guesses from wording',()=>{
 const result=consentPrefill({body:'Consent',fields:[{id:'client_name',type:'ACKNOWLEDGMENT',label:'Agree',required:true},{id:'other_email',type:'EMAIL',label:'Email',required:false}]},input);
 assert.deepEqual(result.answers,{});
 assert.deepEqual(consentPrefill(definition,{...input,client:null}).answers,{appointment_date:'2026-12-09'});
});
test('appointment dates use studio-local day across UTC midnight and client details remain editable defaults',()=>{
 const result=consentPrefill(definition,{...input,startsAt:new Date('2026-12-10T01:00:00Z'),endsAt:new Date('2026-12-10T02:30:00Z')});
 assert.equal(result.answers.appointment_date,'2026-12-09');
 result.answers.client_name='Corrected legal name';assert.equal(input.client.firstName,'Alex');
});
