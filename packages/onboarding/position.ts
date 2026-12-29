import type { OnboardingStep } from './readiness';
import {retiredSetupStep,setupReturnHref,setupScreens,setupStages} from './wizard';
export type SetupPosition={stage:string;item:string};
export function setupPositionKey(user:{id:string;organization_id:string}){return `maia:setup-position:v1:${user.organization_id}:${user.id}`;}
export function parseSetupPosition(value:unknown):SetupPosition|null{
 if(!value||typeof value!=='object')return null;
 const {stage,item}=value as Record<string,unknown>;
 const replacement=retiredSetupStep(stage,item);
 if(replacement)return replacement;
 return typeof stage==='string'&&typeof item==='string'&&setupScreens.some(screen=>screen.id===item&&screen.stage===stage)?{stage,item}:null;
}
export function readSetupPosition(user:{id:string;organization_id:string}):SetupPosition|null{
 try{return parseSetupPosition(JSON.parse(window.localStorage.getItem(setupPositionKey(user))||'null'));}catch{return null;}
}
export function saveSetupPosition(user:{id:string;organization_id:string},position:SetupPosition){
 const valid=parseSetupPosition(position);if(!valid)return;
 try{window.localStorage.setItem(setupPositionKey(user),JSON.stringify(valid));}catch{/* Setup still works when browser storage is unavailable. */}
}
export function resumeSetupHref(position:SetupPosition|null,fallback:string){
 return position?setupReturnHref(position.stage,'studio',position.item):setupReturnHref(setupStages.some(s=>s.id===fallback)?fallback:'studio');
}

export function recommendedSetupPosition(position: SetupPosition | null, steps: OnboardingStep[]) {
 const status = (id: string) => steps.find(step => step.id === id)?.status;
 const unfinished = (id: string) => {
  const state = status(id);
  return state !== undefined && state !== 'COMPLETE' && state !== 'OPTIONAL';
 };
 const needsSetup = (id: string) => unfinished(id) || (id === 'studio_profile' && unfinished('location_hours'));
 const saved = setupScreens.find(screen => screen.stage === position?.stage && screen.id === position?.item);
 const next = setupScreens.find(screen => screen.id !== 'go_live' && needsSetup(screen.id));
 if (saved && (needsSetup(saved.id) || ((saved.id === 'specialties' || saved.id === 'website') && next))) return saved;
 if (next) return next;
 if ((saved?.id === 'go_live' || saved?.id === 'social') && status('social') === 'OPTIONAL') {
  return setupScreens.find(screen => screen.id === 'social');
 }
 return undefined;
}
