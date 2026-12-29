export const websiteSetupHref = '/onboarding?website=1';
export const afterWebsiteSetupHref = '/onboarding?step=payments&item=payments';

// v1 ended at step 3 before request forms were offered. Resume those owners at
// the new forms step rather than claiming that request collection is configured.
export function websiteSetupResume(saved:string|null,legacy:string|null){
 const parse=(value:string|null,max:number)=>value!==null&&/^\d+$/.test(value)&&Number(value)<=max?Number(value):null;
 const current=parse(saved,4);if(current!==null)return current;
 const previous=parse(legacy,3);return previous===null?0:previous>=2?2:previous;
}
