export function studioPolicyUrls(studioSlug: string, origin: string) {
  const path = `/legal/${encodeURIComponent(studioSlug)}`;
  return {
    privacy: new URL(`${path}/privacy`, origin).href,
    terms: new URL(`${path}/terms`, origin).href,
  };
}
