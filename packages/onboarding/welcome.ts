import { z } from 'zod';
import { industrySettings } from './industry';

export const signupSources = {
  search: 'Google or another search engine',
  instagram_ad: 'Instagram ad',
  instagram_post: 'Instagram post or story',
  facebook_ad: 'Facebook ad',
  facebook_post: 'Facebook post or group',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  referral: 'Friend or another professional',
  ai: 'ChatGPT or another AI assistant',
  event: 'Trade show or event',
  other: 'Somewhere else',
} as const;

export const welcomeProfile = z.object({
  industries: industrySettings.shape.industries,
  source: z.enum(Object.keys(signupSources) as [keyof typeof signupSources, ...(keyof typeof signupSources)[]]).nullable(),
  sourceDetail: z.string().trim().max(160).optional(),
}).refine(value => !value.sourceDetail || value.source === 'other', {
  message: 'Choose Somewhere else to add a different source.',
});

export const guidedSetupWelcomePath = '/?welcome=setup';

export function verifiedStudioDestination(result: { next?: string; role?: string; required?: boolean }) {
  const next = result.next || '/';
  return next === '/' && result.role === 'OWNER' && result.required
    ? guidedSetupWelcomePath
    : next;
}
