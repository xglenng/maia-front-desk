import { z } from 'zod';

export const manualIndustrySchema = z.enum(['MASSAGE','ESTHETICS']);
export type ManualIndustry = z.infer<typeof manualIndustrySchema>;

export function manualIndustryFor(form: {metadata?: unknown}) {
  const value = (form.metadata as {manualIndustry?: unknown} | null)?.manualIndustry;
  return value == null ? undefined : manualIndustrySchema.safeParse(value).data;
}

export function matchesManualService(industry: ManualIndustry, type?: string | null) {
  return type === industry;
}
