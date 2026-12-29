import {assertPublicHttpsUrl} from '@/packages/consent';
import {z} from 'zod';
const text=z.string().trim().min(1).max(500);
const publicUrl=z.string().url().max(2048).refine(value=>{try{assertPublicHttpsUrl(value,'Verification URL');return true;}catch{return false;}},'Use a public HTTPS URL.');
export const tollFreeFields=z.object({
 BusinessName:text,BusinessWebsite:publicUrl,NotificationEmail:z.string().email().max(254),
 BusinessStreetAddress:text,BusinessCity:text,BusinessStateProvinceRegion:text,BusinessPostalCode:text,BusinessCountry:z.literal('US'),
 BusinessContactFirstName:text,BusinessContactLastName:text,BusinessContactEmail:z.string().email().max(254),BusinessContactPhone:z.string().regex(/^\+[1-9]\d{7,14}$/),
 BusinessRegistrationNumber:z.string().trim().regex(/^\d{2}-?\d{7}$/).optional(),BusinessRegistrationAuthority:z.literal('EIN').optional(),BusinessRegistrationCountry:z.literal('US').optional(),
 BusinessType:z.enum(['PRIVATE_PROFIT','PUBLIC_PROFIT','NON_PROFIT','GOVERNMENT','SOLE_PROPRIETOR']),
 UseCaseCategories:z.array(z.enum(['ACCOUNT_NOTIFICATIONS','CUSTOMER_CARE','MARKETING'])).min(1).max(3),
 UseCaseSummary:z.string().trim().min(40).max(4096),ProductionMessageSample:z.string().trim().min(20).max(1024),
 OptInImageUrls:z.array(publicUrl).min(1).max(5),OptInType:z.literal('WEB_FORM'),MessageVolume:z.enum(['10','100','1000','10000','100000','250000','500000','750000','1000000','5000000','10000000']),
 PrivacyPolicyUrl:publicUrl,TermsAndConditionsUrl:publicUrl,
}).strict();

export const tollFreeInput=tollFreeFields.superRefine((details, context) => {
 const { BusinessRegistrationNumber, BusinessRegistrationAuthority, BusinessRegistrationCountry, BusinessType } = details;
 if (BusinessType === 'SOLE_PROPRIETOR' && !BusinessRegistrationNumber && !BusinessRegistrationAuthority && !BusinessRegistrationCountry) return;
 if (!BusinessRegistrationNumber || !BusinessRegistrationAuthority || !BusinessRegistrationCountry) {
  context.addIssue({ code:'custom', path:['BusinessRegistrationNumber'], message:'Enter a valid EIN and its registration details.' });
 }
});

export function hostedAppointmentMessaging(businessName: string) {
 return {
  UseCaseCategories: ['CUSTOMER_CARE','ACCOUNT_NOTIFICATIONS'],
  UseCaseSummary: 'The studio sends appointment updates and responds to client inquiries. Clients opt in via a separate, optional unchecked SMS checkbox on the studio’s public booking form.',
  ProductionMessageSample: `${businessName}: Thanks for getting in touch. We received your appointment request and will reply with next steps. Reply STOP to opt out or HELP for help.`,
 };
}
