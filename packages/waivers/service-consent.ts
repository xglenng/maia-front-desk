import type {ManualIndustry} from './manual-consent';
import {nativeDefinition, type NativeField} from './forms';

export const serviceConsent = {
  MASSAGE: {
    name: 'Massage therapy',
    details: 'Massage technique, areas to include and agreed pressure',
    limits: 'Which areas should the therapist avoid? Include any pressure or positioning limits.',
    review: 'We will agree on the areas to work on, pressure, positioning and draping before the session. I can ask for less pressure, more coverage or a change of position at any time.',
    agreement: 'I have discussed the areas included in this session and the draping plan with the therapist.',
  },
  ESTHETICS: {
    name: 'Esthetics',
    details: 'Skin care treatment, treatment areas and products to be used',
    limits: 'Which areas, products or techniques should the provider avoid?',
    review: 'We will review the steps of the treatment, the products involved, expected skin changes and aftercare. I can decline an extraction, exfoliation or other step.',
    agreement: 'I have reviewed the products, treatment steps and aftercare with the provider.',
  },
} satisfies Record<ManualIndustry, {name:string; details:string; limits:string; review:string; agreement:string}>;

export function buildServiceConsent(industry: ManualIndustry, minor: boolean, brand: string, provider: string) {
  const spec = serviceConsent[industry];
  const name = spec.name + (minor ? ' consent · minor / guardian' : ' consent · adult');
  const signer = minor ? 'I am signing for the minor named below. The minor or I can ask to pause or stop the service at any time.'
    : 'I can ask questions, decline a step or stop the service at any time.';
  const body = [brand, `Provider: ${provider}`, '', name, '', spec.review, '', signer,
    'This agreement covers only the service described below. It does not give permission for photos or marketing.'].join('\n');
  const agree = (id: string, label: string): NativeField => ({id, type:'ACKNOWLEDGMENT', label, required:true});
  const identity: NativeField[] = minor ? [
    {id:'minor_name',type:'FULL_NAME',label:'Minor’s full legal name',required:true},
    {id:'minor_date_of_birth',type:'DATE',label:'Minor’s date of birth',required:true},
    {id:'guardian_name',type:'FULL_NAME',label:'Parent or legal guardian’s full legal name',required:true},
    {id:'guardian_relationship',type:'TEXT',label:'Relationship to the minor',required:true},
    agree('guardian_authority','I am the parent or legal guardian and have authority to consent for this minor.'),
  ] : [
    {id:'client_name',type:'FULL_NAME',label:'Full legal name',required:true},
    {id:'date_of_birth',type:'DATE',label:'Date of birth',required:true},
    agree('adult','I confirm I am 18 or older.'),
  ];
  const definition = nativeDefinition.parse({
    body,
    fields: [
      ...identity,
      {id:'appointment_date',type:'DATE',label:'Appointment date',required:true},
      {id:'service_details',type:'LONG_TEXT',label:spec.details,required:true},
      {id:'service_limits',type:'LONG_TEXT',label:spec.limits,required:false},
      agree('service_review',spec.agreement),
      agree('questions','I have discussed the possible risks, alternatives and care instructions with the provider and had a chance to ask questions.'),
      minor ? agree('guardian_agreement','I voluntarily consent to the service described above for the minor named on this form.')
        : agree('voluntary','I voluntarily consent to receive the service described above.'),
    ],
    ...(minor && {
      signerLabel:'Parent or legal guardian',
      signerNameLabel:'Parent or legal guardian’s full legal name',
      signerAgreement:'I have read this form and agree that the drawing above is my signature as the parent or legal guardian.',
    }),
  });
  return {name, audience: minor ? 'MINOR' as const : 'ADULT' as const, definition};
}
