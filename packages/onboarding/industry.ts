import { z } from 'zod';

export const industryOptions = [
  { value: 'TATTOO', label: 'Tattoo' },
  { value: 'PIERCING', label: 'Piercing' },
  { value: 'HAIR', label: 'Hair' },
  { value: 'BARBER', label: 'Barbering' },
  { value: 'MASSAGE', label: 'Massage therapy' },
  { value: 'NAILS', label: 'Nails' },
  { value: 'ESTHETICS', label: 'Esthetics' },
  { value: 'LASHES', label: 'Lashes & brows' },
  { value: 'OTHER', label: 'Other' },
] as const;
export const industry = z.enum(['TATTOO', 'PIERCING', 'HAIR', 'BARBER', 'MASSAGE', 'NAILS', 'ESTHETICS', 'LASHES', 'OTHER']);
export type Industry = z.infer<typeof industry>;
export const industrySettings = z.object({
  industries: z.array(industry).min(1, 'Choose at least one business specialty.').max(industryOptions.length).refine(values => new Set(values).size === values.length, 'Select each specialty only once.'),
  staffTerm: z.string().trim().min(1).max(60),
  consentFormsEnabled: z.boolean(),
  requestFormsEnabled: z.boolean(),
}).strict();
export type IndustrySettingsValue = z.infer<typeof industrySettings>;

export function suggestedStaffTerm(industries: Industry[]) {
  if (industries.length !== 1) return 'provider';
  return { TATTOO: 'artist', PIERCING: 'piercer', HAIR: 'stylist', BARBER: 'barber', MASSAGE: 'massage therapist', NAILS: 'nail technician', ESTHETICS: 'esthetician', LASHES: 'lash and brow stylist', OTHER: 'provider' }[industries[0]];
}
