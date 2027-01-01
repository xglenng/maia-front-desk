'use client';
import {useEffect,useState} from 'react';
import {usePlanFeatures} from '@/components/plan-features';
import UiIcon, { type IconName } from '@/components/ui-icon';
import { useSession } from '@/components/session-gate';

const card = { display: 'block', padding: 22, border: '1px solid #e4dfda', borderRadius: 12, background: '#fff', color: '#181716', textDecoration: 'none' };
export default function SettingsPage() {
  const user = useSession();
  const features=usePlanFeatures();
  const [platform,setPlatform]=useState(false);
  const [welcome,setWelcome]=useState(false);
  useEffect(()=>{setWelcome(new URLSearchParams(window.location.search).get('welcome')==='texting');},[]);
  useEffect(()=>{const abort=new AbortController();fetch('/api/platform/access',{cache:'no-store',signal:abort.signal}).then(async response=>{if(response.ok)setPlatform((await response.json()).allowed===true);}).catch(()=>{});return()=>abort.abort();},[]);

  if (!user) return null;
  const owner = user.role === 'OWNER';

  return <main style={{ maxWidth: 900, margin: '0 auto', padding: '40px 20px 80px', color: '#181716' }}>
    <a href="/">← Dashboard</a><h1>Settings</h1>
    <p style={{ color: '#77736e' }}>Manage studio operations and the information Maia can share with clients.</p>
    {owner&&welcome&&<section aria-labelledby="studio-start" style={{ marginTop: 24 }}>
      <h2 id="studio-start">Set up your studio</h2>
      <p>You can set up bookings while texting is off.</p>
      <ul>
        <li><a href="/settings/services">Add services and prices</a></li>
        <li><a href="/settings/studio#locations">Set studio hours</a></li>
        <li><a href="/settings/scheduling">Set artist availability</a></li>
        <li><a href="/settings/sms?setup=managed">Review shared texting setup</a></li>
      </ul>
    </section>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16, marginTop: 24 }}>
      {platform&&<a href="/platform" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="chart" />Platform dashboard</strong><p>Private artist list, AI/SMS usage, and studio subscriptions.</p></a>}
      <a href="/settings/account" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="settings" />Account &amp; passkeys</strong><p>Manage your personal sign-in methods.</p></a>
      <a href="/invoices" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="document" />Invoices</strong><p>Create invoices, text or email payment links, and track payments.</p></a>
      {owner&&<a href="/settings/billing" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="card" />Maia subscription</strong><p>Start your subscription, redeem an offer code, or manage billing.</p></a>}
      {owner&&<a href="/settings/payments" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="card" />Studio payments</strong><p>Manage the studio’s Stripe connection and payment setup.</p></a>}
      {owner&&<a href="/banking" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="bank" />Banking</strong><p>View studio balances, payout schedules, and recent payouts.</p></a>}
      {owner&&<a href="/settings/team" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="clients" />Team &amp; invitations</strong><p>Invite artists and apprentices to set up their own studio login.</p></a>}
      <a href="/usage" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="chart" />Usage dashboard</strong><p>View SMS segments, AI tokens, and estimated AI costs by artist.</p></a>
      <a href="/onboarding" style={{...card,borderColor:'#b98b7f'}}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="wand" />Guided studio activation</strong><p>Follow one production checklist from business profile through tested go-live.</p></a>
      <a href="/compliance" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="document" />Legal pages</strong><p>Business information, Privacy Policy, and Terms required for SMS registration.</p></a>

      <a href="/settings/sms" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="message" />SMS setup</strong><p>Set up shared studio texting, check verification, or manage an existing number.</p></a>
      <a href="/settings/automations" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="clock" />Automations &amp; review requests</strong><p>Set reply timing, reminders, and each artist’s Google review link.</p></a>
      {owner && <a href="/settings/assistant" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="wand" />AI assistant</strong><p>Set how Maia replies and whose voice it uses.</p></a>}
      <a href="/settings/studio" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="settings" />Studio Configuration</strong><p>Manage public studio details, locations, hours, policies, FAQs, aftercare, and Maia&apos;s receptionist preferences.</p></a>
      {user.organization_slug && <a href={owner?"/settings/website":"/api/studio/website?from=settings"} style={card}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="eye" />Studio website</strong>
        <p>Open your public booking website. Included with every plan and the free trial.</p>
      </a>}
      <a href="/settings/services" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="services" />Services &amp; Pricing</strong><p>Configure the services, durations, and prices Maia can share with clients.</p></a>
      <a href="/settings/scheduling" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="calendar" />Scheduling</strong><p>Manage Maia’s calendar, artist availability, and services. Payment processing is separate.</p></a>


      <a href="/help" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="help" />Help &amp; support</strong><p>Search setup guides and common questions, or contact Maia support.</p></a>
      {<a href="/waivers" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="document" />{features?.consentForms?'Consent forms & waivers':'Client request forms'}</strong><p>{features?.consentForms?'Create Maia consent forms, bring an existing provider, and manage appointment signatures.':'Manage website request forms and view previously signed forms.'}</p></a>}
      <a href="/channels" style={card}><strong style={{ display: 'flex', alignItems: 'center', gap: 12 }}><SettingIcon name="social" />Instagram and Facebook</strong><p>Connect studio social accounts and route direct messages into the unified inbox.</p></a>
    </div>

  </main>;
}

function SettingIcon({ name }: { name: IconName }) {
  return <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 38, height: 38, flexShrink: 0, background: '#f5f4f2', borderRadius: 10 }}><UiIcon name={name} width={22} height={22} /></span>;
}
