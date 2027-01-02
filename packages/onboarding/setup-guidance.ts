import type { OnboardingStep } from './readiness';
import { setupReturnHref, setupScreens } from './wizard';

export function setupGuidance(steps?: OnboardingStep[]) {
  const summary = { label: 'Review setup', href: setupReturnHref('review', 'studio', 'go_live') };
  if (!steps?.length) {
    return { reply: 'I couldn’t check your saved setup progress. Open the setup summary or try again shortly.', action: summary };
  }

  const checks = steps.filter(step => step.status !== 'OPTIONAL');
  const complete = checks.filter(step => step.status === 'COMPLETE').length;
  const next = checks.find(step => step.status !== 'COMPLETE');
  if (!next) {
    return { reply: 'Your setup checks are complete. Review the summary to see which features are ready.', action: summary };
  }

  // Public hours and studio details are edited together.
  const item = next.id === 'location_hours' ? 'studio_profile' : next.id;
  const screen = setupScreens.find(screen => screen.id === item);
  return {
    reply: `${complete} of ${checks.length} setup checks complete.\n\nNext up: ${next.title}\n${next.blockers[0] || next.description}`,
    action: screen ? { label: screen.title, href: setupReturnHref(screen.stage, 'studio', screen.id) } : summary,
  };
}
