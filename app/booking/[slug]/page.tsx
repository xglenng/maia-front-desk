import { notFound } from 'next/navigation';
import PublicBusinessPage, { generateMetadata as studioMetadata } from '@/app/a/[slug]/page';
import { resolveBookingAlias } from '@/packages/studio/website-design.server';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

async function studioParams(params: Props['params']) {
  const { slug } = await params;
  const studio = await resolveBookingAlias(slug);
  if (!studio) notFound();
  return { slug: studio };
}

export async function generateMetadata({ params }: Props) {
  return studioMetadata({ params: studioParams(params) });
}

export default async function BookingAliasPage({ params }: Props) {
  return <PublicBusinessPage params={studioParams(params)} searchParams={Promise.resolve({})}/>;
}
