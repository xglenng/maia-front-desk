import StudioSite, { type StudioSiteQuery } from './studio-site';

export { generateMetadata } from './studio-site';

export const dynamic = 'force-dynamic';

export default function StudioHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: StudioSiteQuery;
}) {
  return <StudioSite params={params} searchParams={searchParams} />;
}
