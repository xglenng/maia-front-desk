import {industryOptions, type Industry} from '@/packages/onboarding/industry';
import type {RequestField} from './request-forms';

export type IntakeStarterKind = `INTAKE_${Industry}`;

export const industryIntakeTemplates = industryOptions.map(({value, label}) => ({
  industry: value,
  kind: `INTAKE_${value}` as IntakeStarterKind,
  title: value === 'OTHER' ? 'General client intake' : `${label} client intake`,
}));

const questions: Record<Industry, string> = {
  TATTOO: 'What design, size, and placement would you like to discuss?',
  PIERCING: 'What placement and jewelry preferences would you like to discuss?',
  HAIR: 'What style, cut, or color would you like to discuss?',
  BARBER: 'What cut, length, or grooming preferences should we discuss?',
  NAILS: 'What nail service, shape, or design would you like to discuss?',
  ESTHETICS: 'What service and skin care goals would you like to discuss?',
  MASSAGE: 'What are your goals and comfort preferences for the session?',
  LASHES: 'What lash or brow service and preferences would you like to discuss?',
  OTHER: 'What service and preferences would you like to discuss?',
};

export function buildIndustryIntake(industry: Industry): {body: string; fields: RequestField[]} {
  return {
    body: 'Please share your preferences before your appointment. Review your answers with your provider and ask any questions before the service begins.',
    fields: [
      {id:'service_preferences', type:'LONG_TEXT', label:questions[industry], required:true},
      {id:'questions', type:'LONG_TEXT', label:'Anything else you would like your provider to know or discuss?', required:false},
      {id:'review', type:'ACKNOWLEDGMENT', label:'My answers are accurate to the best of my knowledge.', required:true},
    ],
  };
}
