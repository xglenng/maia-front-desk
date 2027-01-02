import test from 'node:test';
import {consentFormMatchesService,selectWaiverForm} from '../selection';
import {manualIndustrySchema} from '../manual-consent';
import {consentCatalog} from '../starter-catalog';
import assert from 'node:assert/strict';
import {buildConsentStarter,consentStarterKinds,consentStarterKindsForAudience} from '../consent-starters';
import {nativeDefinition,validateNativeAnswers} from '../forms';
test('starter choices match the selected audience, or show all for any age',()=>{
 assert.deepEqual(consentStarterKindsForAudience('ADULT'),['TATTOO','PIERCING',...manualIndustrySchema.options]);
 assert.deepEqual(consentStarterKindsForAudience('MINOR'),['MINOR_TATTOO','MINOR_PIERCING',...manualIndustrySchema.options.map(id=>'MINOR_'+id)]);
 assert.deepEqual(consentStarterKindsForAudience('ANY'),[...consentStarterKinds]);
 for(const audience of ['ADULT','MINOR'] as const){
  for(const kind of consentStarterKindsForAudience(audience))assert.equal(buildConsentStarter(kind,'Studio','Artist').audience,audience);
 }
});
test('adult starters fit existing fields and resolve each artist brand without source studio data',()=>{
 for(const kind of ['TATTOO','PIERCING'] as const){
  const draft=buildConsentStarter(kind,' North & South $& Studio ',' Alex Rivera ');
  assert.ok(nativeDefinition.safeParse(draft.definition).success);
  const serialized=JSON.stringify(draft);
  assert.ok(serialized.includes('North & South $& Studio'));assert.ok(serialized.includes('Alex Rivera'));
  assert.doesNotMatch(serialized,/Embellished|\bVal\b|127 N 500 E|84770|\{\{/);
  assert.ok((draft.definition.fields?.length||0)<=40);
  assert.equal(draft.audience,'ADULT');
  assert.ok(!draft.definition.fields?.some(field=>field.id==='medical'));assert.equal(draft.definition.fields?.find(field=>field.id==='photo_id')?.required,false);
 }
});
test('minor starters request the minor and guardian details and identify the guardian as signer',()=>{
 for(const [kind,procedure] of [['MINOR_TATTOO','tattoo'],['MINOR_PIERCING','piercing']] as const){
  const draft=buildConsentStarter(kind,'Studio','Artist');
  const fields=draft.definition.fields||[];
  assert.equal(draft.audience,'MINOR');
  assert.equal(draft.name,`Minor ${procedure} consent`);
  assert.ok(fields.some(field=>field.id==='minor_name'&&field.type==='FULL_NAME'&&field.required));
  assert.ok(fields.some(field=>field.id==='minor_date_of_birth'&&field.type==='DATE'&&field.required));
  assert.ok(fields.some(field=>field.id==='guardian_name'&&field.type==='FULL_NAME'&&field.required));
  assert.ok(fields.some(field=>field.id==='guardian_relationship'&&field.type==='TEXT'&&field.required));
  assert.ok(fields.some(field=>field.id==='guardian_authority'&&field.type==='ACKNOWLEDGMENT'&&field.required));
  assert.equal(draft.definition.signerLabel,'Parent or legal guardian');
  assert.match(draft.definition.signerAgreement||'',/parent or legal guardian/i);
  assert.doesNotMatch(JSON.stringify(draft),/minimum age|must be \d{2}/i);
  assert.ok(nativeDefinition.safeParse(draft.definition).success);
 }
});
test('starters require identity and informed agreement but make photography optional',()=>{
 const {definition}=buildConsentStarter('TATTOO','Studio','Artist');
 const fields=definition.fields!;
 assert.equal(fields.find(field=>field.id==='photo_permission')?.required,false);
 assert.equal(fields.find(field=>field.id==='apprentice')?.required,false);
 assert.equal(validateNativeAnswers(definition,{}).success,false);
 const answers=Object.fromEntries(fields.filter(field=>field.required).map(field=>[field.id,field.type==='ACKNOWLEDGMENT'?true:field.type==='DATE'?'2000-01-01':field.type==='PHONE'?'+12025550123':'Synthetic response']));
 assert.equal(validateNativeAnswers(definition,answers).success,true);
 assert.equal(validateNativeAnswers(definition,{...answers,voluntary:false}).success,false);
});
test('template generation requires explicit branding and does not share mutable definitions',()=>{
 assert.throws(()=>buildConsentStarter('TATTOO',' ','Artist'),/studio settings/);
 assert.throws(()=>buildConsentStarter('TATTOO','x'.repeat(161),'Artist'),/studio settings/);
 assert.throws(()=>buildConsentStarter('PIERCING','Studio',''));
 const first=buildConsentStarter('TATTOO','One','First');first.definition.fields![0].label='Changed';
 const second=buildConsentStarter('PIERCING','Two','Second');assert.notEqual(second.definition.fields![0].label,'Changed');
 assert.ok(!JSON.stringify(second).includes('First'));
});

test('consent picker shows the full audience-safe catalog even for a nails-only studio', () => {
 const nails = {industries:['NAILS' as const], consentFormsEnabled:true};
 assert.deepEqual(manualIndustrySchema.options,['MASSAGE','ESTHETICS']);
 assert.deepEqual(new Set(consentCatalog(nails,'ANY')),new Set(consentStarterKinds));
 assert.deepEqual(consentCatalog(nails,'ADULT'),['TATTOO','PIERCING','MASSAGE','ESTHETICS']);
 assert.deepEqual(consentCatalog(nails,'MINOR'),['MINOR_TATTOO','MINOR_PIERCING','MINOR_MASSAGE','MINOR_ESTHETICS']);
 assert.deepEqual(consentCatalog({...nails,consentFormsEnabled:false},'ANY'), []);
 assert.deepEqual(consentCatalog({...nails,industries:['PIERCING']},'ANY').slice(0,2),['PIERCING','MINOR_PIERCING']);
});

test('each specialty has distinct editable adult and guardian service agreements',()=>{
 const labels=new Set<string>();
 assert.equal(new Set(consentStarterKinds).size,8);
 for(const industry of manualIndustrySchema.options){
  for(const kind of [industry,`MINOR_${industry}`] as const){
   const draft=buildConsentStarter(kind,'Test Studio','Test Provider');
   const minor=kind.startsWith('MINOR_');
   assert.equal(draft.audience,minor?'MINOR':'ADULT');
   assert.match(draft.definition.body,/Test Studio.*Test Provider/s);
   assert.doesNotMatch(draft.definition.body,/tattoo|piercing/i);
   if(minor)assert.equal(draft.definition.signerLabel,'Parent or legal guardian');
   const fields=draft.definition.fields!;
   labels.add(fields.find(field=>field.id==='service_details')!.label);
   const answers=Object.fromEntries(fields.filter(field=>field.required).map(field=>[field.id,field.type==='ACKNOWLEDGMENT'?true:field.type==='DATE'?'2000-01-01':'Synthetic response']));
   assert.equal(validateNativeAnswers(draft.definition,answers).success,true);
   for(const id of ['service_review','questions',...(minor?['guardian_authority','guardian_agreement']:['voluntary'])]){
    assert.equal(validateNativeAnswers(draft.definition,{...answers,[id]:false}).success,false);
   }
  }
 }
 assert.equal(labels.size,manualIndustrySchema.options.length);
});

test('manual consent requires a specific matching service and never enters automatic selection',()=>{
 for(const industry of manualIndustrySchema.options){
  const form={id:'manual',metadata:{manualIndustry:industry},serviceId:'s',artistId:'a',audience:'ADULT',priority:1,active:true};
  assert.equal(consentFormMatchesService(form,'s',industry),true);
  assert.equal(consentFormMatchesService(form,'s','BROWS'),false);
  assert.equal(consentFormMatchesService(form,'s','TATTOO'),false);
  assert.equal(consentFormMatchesService(form,'other',industry),false);
  assert.equal(consentFormMatchesService({...form,serviceId:null},null,industry),false);
  assert.equal(selectWaiverForm([form],{artistId:'a',serviceId:'s',serviceType:industry,isMinor:false}),null);
 }
});
