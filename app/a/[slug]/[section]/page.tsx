import { notFound } from 'next/navigation';
import StudioSite, { type StudioSiteQuery } from '../studio-site';

export const dynamic = 'force-dynamic';

export default async function StudioSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; section: string }>;
  searchParams: StudioSiteQuery;
}) {
  const { slug, section } = await params;
  if (section !== 'services' && section !== 'contact' && section !== 'book') notFound();
  return <StudioSite params={Promise.resolve({ slug })} searchParams={searchParams} section={section} />;
}
