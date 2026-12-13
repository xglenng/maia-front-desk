// Use the same configured application origin as billing and verification.
export function emailOrigin(env: Record<string,string|undefined> = process.env): URL {
  const url = new URL(env.MAIA_BILLING_APP_URL || env.NEXT_PUBLIC_APP_URL || '');
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Email application URL is not configured');
  return new URL(url.origin);
}
