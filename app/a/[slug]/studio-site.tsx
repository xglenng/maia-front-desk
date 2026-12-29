import {websiteSetupHref} from '@/packages/onboarding/website-setup-policy';
import {headers} from 'next/headers';
import {NextRequest} from 'next/server';
import {cache,type CSSProperties} from 'react';
import {identity} from '@/packages/auth/server';
import {websiteCoverSource,websiteDesignStyle,websiteSocialLabels} from '@/packages/studio/website-design';
import styles from './studio.module.css';
import { notFound } from 'next/navigation';
import { publicBookingTarget } from '@/packages/studio/public-site-policy';
import { publicStudioSite } from '@/packages/studio/public-site.server';
import ContactForm from './contact-form';
import RequestCard from './request-card';
import {setupReturnHref,setupScreens} from '@/packages/onboarding/wizard';

const loadSite = cache(publicStudioSite);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const site = await loadSite(slug, undefined);
  const title = site?.design?.title || site?.name;
  return title ? { title, openGraph: { title } } : {};
}

function webLink(value?: string | null) {
  try { const url = new URL(value || ''); return ['https:', 'http:'].includes(url.protocol) ? url.href : undefined; } catch { return undefined; }
}
function phoneLink(phone: string) { return `tel:${phone.replace(/[^+\d]/g, '')}`; }

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];

function timeLabel(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  return `${hour % 12 || 12}${minute ? ':' + String(minute).padStart(2, '0') : ''} ${hour < 12 ? 'AM' : 'PM'}`;
}
function servicePrice(service: { pricingType: string; hourlyRateCents: number | null; basePriceCents: number | null; startingAt: boolean }) {
  if (service.pricingType === 'QUOTE') return 'By quote';
  const hourly = service.pricingType === 'HOURLY';
  const cents = hourly ? service.hourlyRateCents : service.basePriceCents;
  if (cents === null) return undefined;
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
  return `${service.startingAt ? 'From ' : ''}${amount}${hourly ? '/hr' : ''}`;
}

export type StudioSiteQuery = Promise<{
  fromSmsSetup?: string; from?: string; setupStep?: string; setupItem?: string;
  websiteSetup?: string; designPreview?: string;
}>;

export default async function StudioSite({ params, searchParams, section }: {
  params: Promise<{ slug: string }>;
  searchParams: StudioSiteQuery;
  section?: 'services' | 'contact' | 'book';
}) {
  const { slug } = await params;
  const query=await searchParams;
  const preview=query.designPreview==='1';
  const viewer=preview?await identity(new NextRequest('https://maia.invalid',{headers:await headers()})):undefined;
  if(preview&&!viewer)notFound();
  const site = await loadSite(slug,preview?viewer!:undefined);
  if (!site) notFound();
  const { fromSmsSetup, from,setupStep,setupItem,websiteSetup } = await searchParams;
  const setupPreview=setupScreens.some(screen=>screen.stage===setupStep&&screen.id===setupItem);
  const locationsWithAddress = site.locations.filter(location =>
    location.addressLine1 || location.addressLine2 || location.city || location.region || location.postalCode || location.country);
  const hasContact = Boolean(site.phone || site.email || locationsWithAddress.length);
  const locationsWithHours = site.locations.filter(location => location.hoursConfigured || location.hours.length);
  const cover = websiteCoverSource(site.design?.cover);
  const homeHref = `/a/${encodeURIComponent(slug)}`;
  const servicesHref = `${homeHref}/services`;
  const contactHref = `${homeHref}/contact`;
  const bookingTarget = site.requests.length ? publicBookingTarget(site.requests) : undefined;
  const bookingHref = bookingTarget ? `${homeHref}/book${bookingTarget}` : undefined;
  const SectionTitle = section ? 'h1' : 'h2';
  const privacy = webLink(site.legal?.privacy), terms = webLink(site.legal?.terms);
  return <main className={styles.site} inert={preview||undefined} data-design-preview={preview?'true':undefined} data-designed={site.design?'true':undefined} data-layout={site.design?.layout} data-alignment={site.design?.alignment} style={site.design?websiteDesignStyle(site.design) as CSSProperties:undefined}>
    {preview&&<p className={styles.previewNotice}>Design preview · Not published. Request forms remain subject to their own publishing settings.</p>}
    <div className={styles.container}>
      {(from === 'settings' || from === 'studio' || fromSmsSetup) && <nav className={styles.backLinks} aria-label="Studio settings">
        {from==='studio'&&<a href={websiteSetup==='1'?websiteSetupHref:setupPreview?setupReturnHref(setupStep||null,'studio',setupItem):'/settings/studio'}>{websiteSetup==='1'||setupPreview?'← Return to setup':'← Back to Maia'}</a>}
        {from === 'settings' && <a href="/settings">← Back to Settings</a>}
        {fromSmsSetup && <a href={`/settings/sms?tab=consent&artistId=${encodeURIComponent(fromSmsSetup)}`}>← Back to SMS setup</a>}
      </nav>}
      <nav className={styles.navigation} aria-label="Studio website">
        <a className={styles.brand} href={homeHref}>{site.logoUrl&&<img src={site.logoUrl} alt="" style={{maxWidth:120,maxHeight:52,objectFit:'contain',verticalAlign:'middle',marginRight:12}}/>}{site.name}</a>
        <div><a href={`${homeHref}#about`}>About</a><a aria-current={section==='services'?'page':undefined} href={servicesHref}>Services</a><a aria-current={section==='contact'?'page':undefined} href={contactHref}>Contact</a>{bookingHref && <a className={styles.navBooking} aria-current={section==='book'?'page':undefined} href={bookingHref}>Book now</a>}{site.faqs.length > 0 && <a href={`${homeHref}#faq`}>FAQ</a>}</div>
      </nav>
      {!section && <><header id="home" className={styles.hero} data-cover={cover?'true':undefined}>
        {cover && <img src={cover} alt="" className={styles.coverImage} fetchPriority="high"/>}
        <h1>{site.name}</h1>
        <p>{site.requests.length ? 'Tell us what you have in mind. Choose a request form below and our team will review your details.' : 'Get in touch with our team to ask about services and appointments.'}</p>
        <div className={styles.heroLinks}>
          <a className={styles.action} href={bookingHref || servicesHref}>{bookingHref ? 'Book now' : 'View services'}</a>
          {site.faqs.length > 0 && <a className={styles.heroContact} href="#faq">Have a question?</a>}
        </div>
      </header>
      <section id="about" className={styles.section}>
        <h2>About {site.name}</h2>
        {site.design?.about && <p className={styles.aboutCopy}>{site.design.about}</p>}
        {site.industryContent.specialties && <p className={styles.intro}>{site.industryContent.specialties}</p>}
        <h3>Business hours</h3>
        {locationsWithHours.length ? <div className={styles.locations}>{locationsWithHours.map(location => <article className={styles.hours} key={location.id}>
          {locationsWithHours.length > 1 && <h4>{location.name}</h4>}
          <dl>{weekOrder.map(day => {
            const intervals = location.hours.filter(hour => hour.dayOfWeek === day);
            return <div key={day}><dt>{days[day]}</dt><dd>{intervals.length ? intervals.map(hour => `${timeLabel(hour.startMinute)}–${timeLabel(hour.endMinute)}`).join(', ') : 'Closed'}</dd></div>;
          })}</dl>
        </article>)}</div> : <p className={styles.intro}>Contact the studio for business hours.</p>}
      </section></>}
      {(!section || section==='services') && <section id="services" className={styles.section}>
        <SectionTitle>Services</SectionTitle>
        {site.menu.length ? <ul className={styles.menu}>{site.menu.map(service => <li key={service.id}>
          <div><h3>{service.name}</h3><p>{service.provider} · {service.durationMinutes} min</p>
          {service.description && <p>{service.description}</p>}</div>
          <strong>{servicePrice(service)}</strong>
        </li>)}</ul> : <p className={styles.intro}>Services will appear here when the studio adds them.</p>}
      </section>}
      {(section==='book' || (!section && site.requests.length > 0)) && <section id="requests" className={styles.section}>
        <SectionTitle>Request an appointment</SectionTitle>
        {site.requests.length > 0
          ? <p className={styles.intro}>Choose a form to send your details to the studio for review. The studio will confirm your appointment separately.</p>
          : <p className={styles.intro}>Contact the studio to request an appointment. <a href={contactHref}>View contact details</a></p>}
        <div className={styles.requests}>{site.requests.map(form => <RequestCard key={form.id} id={`request-${form.id}`} openByDefault={section==='book' && bookingTarget===`#request-${form.id}`} name={form.name} artist={form.artist} token={form.token}/>)}</div>
      </section>}
      {(!section || section==='contact') && <section id="contact" className={styles.section}>
        <SectionTitle>Visit &amp; contact</SectionTitle>
        {!hasContact && <p className={styles.intro}>Contact details will be available here soon.</p>}
        {(site.phone || site.email) && <p className={styles.contactName}>{site.name}</p>}
        {(site.phone || site.email) && <div className={styles.contactLinks}>
          {site.phone && <a href={phoneLink(site.phone)}><span>Call us</span><strong>{site.phone}</strong></a>}
          {site.email && <a href={`mailto:${site.email}`}><span>Email us</span><strong>{site.email}</strong></a>}
        </div>}
        {site.design?.links && <div className={styles.contactLinks}>{Object.entries(site.design.links).map(([platform, value]) => {
          const url = webLink(value);
          return url && <a key={platform} href={url}>{websiteSocialLabels[platform as keyof typeof websiteSocialLabels]}</a>;
        })}</div>}
        {site.email && <ContactForm email={site.email} studioName={site.name}/>}
        <div className={styles.locations}>{locationsWithAddress.map(location => <article key={location.id} className={styles.location}>
          <h3>{location.name}</h3><address>{[location.addressLine1, location.addressLine2, [location.city, location.region, location.postalCode].filter(Boolean).join(' '), location.country].filter(Boolean).map((line, i) => <div key={i}>{line}</div>)}</address>
        </article>)}</div>
      </section>}
      {!section && site.faqs.length > 0 && <section id="faq" className={styles.section}>
        <span className={styles.sectionLabel}>Before your visit</span><h2>Frequently asked questions</h2>
        <div className={styles.faqs}>{site.faqs.map(faq => <details key={faq.id}><summary>{faq.question}</summary>{faq.location && <span className={styles.faqLocation}>{faq.location}</span>}<p>{faq.answer}</p></details>)}</div>
      </section>}
      <footer className={styles.footer}><span>{site.name}</span><div>{site.smsLinks.map(link => <a key={link.url} href={link.url}>SMS preferences · {link.artist}</a>)}{privacy && <a href={privacy}>Studio Privacy Policy</a>}{terms && <a href={terms}>Studio Terms</a>}<a href="/legal/privacy">Maia Privacy Policy</a><a href="/legal/terms">Maia Terms &amp; Conditions</a><span>Powered by Maia</span></div></footer>
    </div>
  </main>;
}
