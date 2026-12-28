import {billingSelection} from '@/packages/billing/plans';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function setupAccountPath(ownerId: string, selection?: string): string {
  if (!uuid.test(ownerId)) throw Error('Invalid setup account');
  const query=new URLSearchParams({owner:ownerId});
  if(selection){const chosen=billingSelection(selection);query.set('plan',chosen.plan);if(chosen.aiAddon&&chosen.plan!=='premium')query.set('ai','1');}
  return '/setup-account?' + query;
}
// This hint only detects a mismatch. It never authenticates or selects a tenant.
export function setupAccountMatches(ownerId: string, user: {id: string; role: string}): boolean {
  return uuid.test(ownerId) && user.id === ownerId && user.role === 'OWNER';
}

// An owner hint identifies an email link even if its fragment was dropped.
export function verificationLinkState(ownerHint: string | null, token: string) {
  if (token) return 'confirmation';
  return ownerHint ? 'incomplete-email-link' : 'signup';
}
