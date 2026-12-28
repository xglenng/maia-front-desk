export const guidedSetupWelcomePath = '/?welcome=setup';

export function verifiedStudioDestination(result: { next?: string; role?: string; required?: boolean }) {
  const next = result.next || '/';
  return next === '/' && result.role === 'OWNER' && result.required
    ? guidedSetupWelcomePath
    : next;
}
