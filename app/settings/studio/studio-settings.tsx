'use client';
import {usePlanFeatures} from '@/components/plan-features';
import KnowledgeSuggestions from '@/components/studio-knowledge-suggestions';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '@/components/session-gate';
import WebsiteDesignEditor from '@/components/website-design-editor';
import StudioLogoSetting from './studio-logo-setting';
import IndustrySettings from '@/components/industry-settings';
import { industrySettings, type IndustrySettingsValue } from '@/packages/onboarding/industry';
import { isValidIanaTimezone, validBusinessHours } from '@/packages/studio/config-policy';
import styles from './studio-settings.module.css';
import { setupScreens } from '@/packages/onboarding/wizard';

type Visibility = 'CLIENT_VISIBLE' | 'AI_INTERNAL';
type ResponseLength = 'SHORT' | 'STANDARD' | 'DETAILED';
type Tone = 'WARM' | 'PROFESSIONAL' | 'FRIENDLY';
type Hours = { dayOfWeek: number; startMinute: number; endMinute: number };
type Location = {
  id: string;
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  timezone: string;
  businessHoursConfigured: boolean;
  isPrimary: boolean;
  active: boolean;
  hours: Hours[];
};
type Rule = { id?: string; artistId: string; category: string; rule: string; visibility: Visibility; priority: number; active: boolean };
type Faq = { id?: string; locationId: string | null; category: string | null; question: string; answer: string; active: boolean; sortOrder: number };
type Aftercare = { id?: string; locationId: string | null; serviceType: string | null; category: string | null; title: string; instructions: string; active: boolean; sortOrder: number };
type ArtistSettings = { artistId: string; displayName: string; bio: string | null; bookingEnabled: boolean; requiresSupervisorApproval: boolean; receptionistEnabled: boolean; receptionistTone: Tone; receptionistGreeting: string | null; receptionistInstructions: string | null; responseLength: ResponseLength };
const replyVoicePresets = {
  'First person': 'Reply in first person using “I” for how you can help and “we” for studio services and policies. Avoid referring to the studio as a separate third party. Never claim to be the artist or promise to perform a service yourself.',
  'Shop assistant': 'Reply as Maia, the studio’s shop assistant. Use “I” for help you can provide and “our team” for actions that need a staff member. Never claim to be the artist or promise a staff action you cannot confirm.',
} as const;

function withReplyVoice(instructions: string | null, voice: keyof typeof replyVoicePresets) {
  const otherInstructions = (instructions ?? '').split('\n')
    .filter(line => !Object.values(replyVoicePresets).some(preset => preset === line.trim()))
    .join('\n').trim();
  return [otherInstructions, replyVoicePresets[voice]].filter(Boolean).join('\n\n');
}

function withReceptionistStarters(artist: ArtistSettings, aiReplies: boolean) {
  return {
    ...artist,
    bio: artist.bio ?? `Meet ${artist.displayName.trim()}.`,
    receptionistGreeting: artist.receptionistGreeting ?? (aiReplies ? 'Hi! Thanks for reaching out. How can I help you today?' : null),
    receptionistInstructions: artist.receptionistInstructions ?? (aiReplies ? 'Use our saved services, prices, and policies. If you’re unsure, ask a short follow-up question or pass the conversation to our team.' : null),
  };
}

type Config = { profile: { publicName: string | null; publicPhone: string | null; publicEmail: string | null; website: string | null; timezone: string }; rules: Rule[]; faqs: Faq[]; aftercare: Aftercare[]; artists: ArtistSettings[] };

type LocationDraft = Omit<Location, 'id' | 'hours'> & { id?: string; hours: Hours[] };
const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const field = { width: '100%', boxSizing: 'border-box' as const, padding: '12px 14px', border: '1px solid #ded9e5', borderRadius: 11, font: 'inherit' };
const label = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 };
const panel = { border: '1px solid #e6e3ec', borderRadius: 20, padding: 26, background: '#fff', marginTop: 16 };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14 };
const button = { border: 0, borderRadius: 11, padding: '12px 18px', background: '#181716', color: '#fff', fontWeight: 700, cursor: 'pointer' };
const secondary = { border: '1px solid #ded9e5', borderRadius: 11, padding: '11px 16px', background: '#fff', color: '#181716', fontWeight: 600, cursor: 'pointer' };
const emptyLocation: LocationDraft = { name: '', addressLine1: '', addressLine2: '', city: '', region: '', postalCode: '', country: '', phone: '', email: '', timezone: 'America/Denver', businessHoursConfigured: false, isPrimary: true, active: true, hours: [] };

function minuteTime(value: number) { return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }
function timeMinute(value: string) { const [hour, minute] = value.split(':').map(Number); return hour! * 60 + minute!; }
function nullable(value: string | null | undefined) { return value?.trim() || null; }
async function readJson(response: Response) {
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value.message === 'string' ? value.message : typeof value.error === 'string' ? value.error : 'Unable to save studio configuration.');
  return value;
}

export default function StudioSettings({embeddedTask,onSaved,onSavingChange}:{embeddedTask?:'studio_profile'|'knowledge'|'receptionist';onSaved?:(intent?: string)=>void;onSavingChange?:(busy:boolean)=>void}={}) {
 const features=usePlanFeatures();
  const Container=embeddedTask?'section':'main';
  const user = useSession();
  const organizationId = user?.organization_id || '';
  const [setupTask, setSetupTask] = useState<string | null>(embeddedTask||null);
  useEffect(() => {
    if(embeddedTask)return;
    const query = new URLSearchParams(window.location.search);
    const item = query.get('onboardingItem');
    if (['studio_profile', 'knowledge', 'receptionist'].includes(item || '') && setupScreens.some(screen => screen.stage === query.get('onboardingStep') && screen.id === item)) setSetupTask(item);
  }, [embeddedTask]);
  const [config, setConfig] = useState<Config | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationDraft, setLocationDraft] = useState<LocationDraft>({ ...emptyLocation });
  const savedLocation = useRef(locationDraft);
  const guidedProfile = embeddedTask === 'studio_profile';
  const guidedReceptionist = embeddedTask === 'receptionist';
  const footerSave = guidedProfile || guidedReceptionist;
  const locationChanged = JSON.stringify(locationDraft) !== JSON.stringify(savedLocation.current);
  const [selectedLocation, setSelectedLocation] = useState('');
  const [selectedArtist, setSelectedArtist] = useState('');
  const [addingArtist, setAddingArtist] = useState(false);
  const [newArtistName, setNewArtistName] = useState('');
  const [newArtistBio, setNewArtistBio] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(()=>{onSavingChange?.(saving);return()=>onSavingChange?.(false);},[saving,onSavingChange]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [industry, setIndustry] = useState<IndustrySettingsValue | null>(null);
  const [savedIndustry, setSavedIndustry] = useState<IndustrySettingsValue | null>(null);
  const [industryError, setIndustryError] = useState('');
  const [industryRefresh, setIndustryRefresh] = useState(0);
  const [industrySaveVersion, setIndustrySaveVersion] = useState(0);

  async function load() {
    if (!organizationId) return;
    setLoading(true);
    setError('');
    try {
      const params = `organizationId=${encodeURIComponent(organizationId)}`;
      const [configuration, locationData] = await Promise.all([
        fetch(`/api/studio/config?${params}`, { cache: 'no-store' }).then(readJson),
        fetch(`/api/studio/locations?${params}`, { cache: 'no-store' }).then(readJson),
      ]);
      setConfig(configuration as Config);
      const loadedLocations = locationData.locations as Location[];
      setLocations(loadedLocations);
      setSelectedArtist(current => configuration.artists.some((artist: ArtistSettings) => artist.artistId === current) ? current : configuration.artists[0]?.artistId || '');
      const nextLocationId = loadedLocations.some(location => location.id === selectedLocation) ? selectedLocation : loadedLocations[0]?.id || '';
      setSelectedLocation(nextLocationId);
      const loaded = loadedLocations.find(location => location.id === nextLocationId);
      setLocationDraft(savedLocation.current = loaded ? { ...loaded, hours: loaded.hours.map(hour => ({ ...hour })) } : { ...emptyLocation, timezone: configuration.profile.timezone });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load Studio Configuration.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [organizationId]);
  useEffect(() => {
    if (!organizationId || footerSave) return;
    const controller = new AbortController();
    setIndustry(null); setSavedIndustry(null); setIndustryError('');
    fetch('/api/studio/industry', { cache: 'no-store', signal: controller.signal }).then(readJson).then(data => {
      if (!controller.signal.aborted) { setIndustry(data.settings); setSavedIndustry(data.settings); }
    }).catch(reason => {
      if (!controller.signal.aborted) setIndustryError(reason instanceof Error ? reason.message : 'Unable to load specialties and forms.');
    });
    return () => controller.abort();
  }, [organizationId, industryRefresh, footerSave]);

  const savedArtist = useMemo(() => config?.artists.find(artist => artist.artistId === selectedArtist), [config, selectedArtist]);

  const activeArtist = guidedReceptionist && savedArtist
    ? withReceptionistStarters(savedArtist, features?.aiReplies === true)
    : savedArtist;

  async function saveConfiguration(event: FormEvent) {
    event.preventDefault();
    if (!config || saving) return;
    setError(''); setNotice('');
    if (!footerSave && user?.role === 'OWNER' && (!industry || !savedIndustry)) {
      setError('Load specialties and forms before saving. Retry loading the section.');
      return;
    }
    const changedIndustry = user?.role === 'OWNER' && JSON.stringify(industry) !== JSON.stringify(savedIndustry);
    const validatedIndustry = changedIndustry ? industrySettings.safeParse(industry) : null;
    if (validatedIndustry && !validatedIndustry.success) {
      const issue = validatedIndustry.error.issues[0];
      setError(issue.path[0] === 'industries' ? 'Select at least one valid business specialty.' : `Check staff terminology: ${issue.message}`);
      return;
    }
    if (guidedProfile && locationChanged) {
      if (!locationDraft.name.trim()) {
        setError('Enter a location name before saving its details or hours.');
        return;
      }
      if (!isValidIanaTimezone(locationDraft.timezone.trim()) || !validBusinessHours(locationDraft.hours)) {
        setError('Check the location timezone and make sure each closing time is after its opening time.');
        return;
      }
    }
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? undefined;
    setSaving(true);
    try {
      const result = await readJson(await fetch('/api/studio/config', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          profile: { ...config.profile, publicName: nullable(config.profile.publicName), publicPhone: nullable(config.profile.publicPhone), publicEmail: nullable(config.profile.publicEmail), website: nullable(config.profile.website) },
          rules: config.rules,
          faqs: config.faqs.map(faq => ({ ...faq, category: nullable(faq.category) })),
          aftercare: config.aftercare.map(item => ({ ...item, category: nullable(item.category), serviceType: nullable(item.serviceType) })),
          artists: config.artists.map(artist => {
            const value = guidedReceptionist && activeArtist?.artistId === artist.artistId ? activeArtist : artist;
            return { ...value, bio: nullable(value.bio), receptionistGreeting: nullable(value.receptionistGreeting), receptionistInstructions: nullable(value.receptionistInstructions) };
          }),
          ...(validatedIndustry?.success ? { industry: validatedIndustry.data } : {}),
        }),
      }));
      const attachIds = <T extends { id?: string }>(items: T[], ids: string[]) => {
        let index = 0;
        return items.map(item => item.id ? item : { ...item, id: ids[index++] });
      };
      setConfig(current => current ? { ...current, rules: attachIds(current.rules, result.created.rules), faqs: attachIds(current.faqs, result.created.faqs), aftercare: attachIds(current.aftercare, result.created.aftercare) } : current);
      if (validatedIndustry?.success) {
        setIndustry(validatedIndustry.data); setSavedIndustry(validatedIndustry.data);
        window.dispatchEvent(new Event('maia-industry-settings'));
      }
      setIndustrySaveVersion(version => version + 1);
      if (guidedProfile && locationChanged) await persistLocation();
      setNotice(guidedReceptionist ? 'Receptionist settings saved.' : guidedProfile ? 'Studio details saved.' : 'Studio configuration saved.');
      onSaved?.(intent);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save studio configuration.');
    } finally { setSaving(false); }
  }

  function editLocation(id: string) {
    if (guidedProfile && locationChanged && !window.confirm('Switch locations and discard unsaved location changes?')) return;
    const location = locations.find(item => item.id === id);
    setSelectedLocation(id);
    setLocationDraft(savedLocation.current = location ? { ...location, hours: location.hours.map(hour => ({ ...hour })) } : { ...emptyLocation, timezone: config?.profile.timezone || 'UTC', isPrimary: locations.length === 0 });
  }

  function setDay(dayOfWeek: number, open: boolean) {
    setLocationDraft(current => {
      const existing = current.hours.filter(hour => hour.dayOfWeek !== dayOfWeek);
      return { ...current, hours: open ? [...existing, { dayOfWeek, startMinute: 600, endMinute: 1020 }].sort((a, b) => a.dayOfWeek - b.dayOfWeek) : existing };
    });
  }

  function setHour(dayOfWeek: number, key: 'startMinute' | 'endMinute', value: string) {
    setLocationDraft(current => ({ ...current, hours: current.hours.map(hour => hour.dayOfWeek === dayOfWeek ? { ...hour, [key]: timeMinute(value) } : hour) }));
  }

  async function saveLocation(event?: Pick<Event, 'preventDefault'>) {
    event?.preventDefault();
    if (!organizationId || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await persistLocation();
      setNotice('Location and business hours saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save location.');
    } finally { setSaving(false); }
  }

  async function persistLocation() {
    const { id, hours } = locationDraft;
    const payload = {
      organizationId,
      ...(id ? { locationId: id } : {}),
      name: locationDraft.name,
      addressLine1: locationDraft.addressLine1,
      addressLine2: locationDraft.addressLine2,
      city: locationDraft.city,
      region: locationDraft.region,
      postalCode: locationDraft.postalCode,
      country: locationDraft.country,
      phone: locationDraft.phone,
      email: locationDraft.email,
      timezone: locationDraft.timezone,
      isPrimary: locationDraft.isPrimary,
      active: locationDraft.active,
      ...(guidedProfile && JSON.stringify(hours) === JSON.stringify(savedLocation.current.hours) ? {} : { hours }),
    };
    const response = await fetch('/api/studio/locations', {
      method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await readJson(response);
    const location: Location = result.location;
    setSelectedLocation(location.id);
    setLocationDraft(savedLocation.current = location);
    setLocations(current => [
      ...current.filter(item => item.id !== location.id).map(item => location.isPrimary ? { ...item, isPrimary: false } : item),
      location,
    ]);
    // Reconcile server-side primary-location changes without making a committed save fail.
    void fetch(`/api/studio/locations?organizationId=${encodeURIComponent(organizationId)}`, { cache: 'no-store' })
      .then(readJson).then(data => setLocations(data.locations as Location[])).catch(() => {});
  }

  async function createArtist(event: FormEvent) {
    event.preventDefault();
    if (!organizationId || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await readJson(await fetch('/api/studio/artists', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId, displayName: newArtistName, bio: nullable(newArtistBio), bookingEnabled: true }),
      }));
      await load();
      setSelectedArtist(result.artist.artistId);
      setAddingArtist(false);
      setNewArtistName(''); setNewArtistBio('');
      setNotice('Artist profile created.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create artist profile.');
    } finally { setSaving(false); }
  }

  if (!user) return null;
  if (loading && !config) return <Container style={{ maxWidth: 960, margin: '0 auto', padding: 32 }}><h1>Studio Configuration</h1><p>Loading studio settings…</p></Container>;
  if (!config) return <Container style={{ maxWidth: 960, margin: '0 auto', padding: 32 }}><h1>Studio Configuration</h1><p role="alert">{error || 'Studio configuration could not be loaded.'}</p></Container>;

  const patchConfig = (update: Partial<Config>) => { setNotice(''); setConfig(current => current ? { ...current, ...update } : current); };
  const updateArtist = (update: Partial<ArtistSettings>) => patchConfig({ artists: config.artists.map(artist => artist.artistId === selectedArtist ? { ...artist, ...update } : artist) });

  const feedback = <>
    {error && <p role="alert" style={{ background: '#fff0f0', color: '#8b1e1e', padding: 12, borderRadius: 6 }}>{error}</p>}
    {notice && <p role="status" style={{ background: '#eef5ee', color: '#2f7651', padding: 12, borderRadius: 6 }}>{notice}</p>}
  </>;

  const ReceptionistPanel = guidedReceptionist ? 'section' : 'details';
  const permissions: Array<{ key: 'bookingEnabled' | 'receptionistEnabled' | 'requiresSupervisorApproval'; title: string; description: string; disabled?: boolean }> = [
    { key: 'bookingEnabled', title: 'Allow new bookings', description: 'Clients can book this provider during their available hours for services they offer.' },
    ...(features?.aiReplies ? [{ key: 'receptionistEnabled' as const, title: 'Enable Maia replies', description: 'Maia can help with messages on connected channels. Your reply and review settings determine whether it sends or drafts replies.' }] : []),
    { key: 'requiresSupervisorApproval', title: 'Require owner review', description: 'Use for apprentices. Maia drafts replies for review and an owner must approve booking requests that need review.', disabled: user.role !== 'OWNER' },
  ];

  return <Container className={styles.page}>
    {!embeddedTask&&<a href="/settings">← Settings</a>}
    {!embeddedTask&&<header className={styles.header}>
      <div><span className={styles.eyebrow}>Your business, your way</span><h1>{setupTask === 'studio_profile' ? 'Your studio details' : setupTask === 'knowledge' ? 'Studio knowledge' : setupTask === 'receptionist' ? 'Your receptionist' : 'Studio settings'}</h1><p>Manage your public details, business specialties, and the knowledge Maia uses.</p></div>
      <button type="submit" form="studio-config-form" disabled={saving || (user.role === 'OWNER' && !industry)} style={button}>{saving ? 'Saving…' : 'Save configuration'}</button>
    </header>}
    {!footerSave && feedback}

    {!setupTask && (industry ? <IndustrySettings mode="embedded" settings={industry} onChange={value => { setIndustry(value); setNotice(''); }} disabled={user.role !== 'OWNER' || saving} saveVersion={industrySaveVersion} /> : <p role={industryError ? 'alert' : 'status'}>{industryError || 'Loading specialties and forms…'} {industryError && <button type="button" onClick={() => setIndustryRefresh(value => value + 1)}>Retry</button>}</p>)}
    {industry && user.role !== 'OWNER' && <p>Only the business owner can change specialties and form settings.</p>}
    {!setupTask && <><StudioLogoSetting /><WebsiteDesignEditor/></>}
    <form id="artist-create-form" onSubmit={createArtist} />
    <form id="studio-config-form" noValidate onSubmit={saveConfiguration}>
      <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      {(!setupTask || setupTask === 'studio_profile') && <>
      <section id="business-profile" className={styles.profileCard} style={panel}>
        <div className={styles.sectionTitle}><div><h2>Business profile</h2><p>These details appear on your studio website. Leave phone or email blank to hide it.</p></div>{user.organization_slug && <a className={styles.previewLink} href={`/api/studio/website?from=studio${embeddedTask?`&setupStep=${embeddedTask==='receptionist'?'review':'studio'}&setupItem=${embeddedTask}`:''}`}>Preview website</a>}</div>
        <div className={styles.profileGrid}>
          <label style={label}>Public business name<input maxLength={120} value={config.profile.publicName || ''} onChange={event => patchConfig({ profile: { ...config.profile, publicName: event.target.value } })} style={field} /></label>
          <label style={label}>Public phone<input type="tel" autoComplete="tel" maxLength={32} value={config.profile.publicPhone || ''} onChange={event => patchConfig({ profile: { ...config.profile, publicPhone: event.target.value } })} style={field} /></label>
          <label style={label}>Public email<input autoComplete="email" type="email" maxLength={254} value={config.profile.publicEmail || ''} onChange={event => patchConfig({ profile: { ...config.profile, publicEmail: event.target.value } })} style={field} /></label>
          <label style={label}>External website (optional)<input type="url" maxLength={240} value={config.profile.website || ''} onChange={event => patchConfig({ profile: { ...config.profile, website: event.target.value } })} style={field} /></label>
          <label style={label}>Organization timezone<input maxLength={80} value={config.profile.timezone} onChange={event => patchConfig({ profile: { ...config.profile, timezone: event.target.value } })} style={field} /></label>
        </div>
      </section>

      <details id="locations" className={styles.profileCard} style={panel} open={guidedProfile || undefined}><summary>Locations &amp; business hours</summary>
        <div style={sectionHeader}><div><p style={{ color: '#706b66' }}>Add your public address and opening hours. Set bookable availability separately.</p></div><button type="button" onClick={() => editLocation('')} style={secondary}>Add location</button></div>
        {locations.map(location => <button key={location.id} type="button" onClick={() => editLocation(location.id)} style={{ ...secondary, margin: '0 8px 12px 0', borderColor: selectedLocation === location.id ? '#8f2f22' : '#ccc' }}>{location.name}{location.isPrimary ? ' · Primary' : ''}{!location.active ? ' · Inactive' : ''}</button>)}
        <div style={{ borderTop: '1px solid #eee', paddingTop: 14 }}>
          <div className={styles.profileGrid}>
            <label style={label}>Location name<input required maxLength={120} value={locationDraft.name} onChange={event => setLocationDraft({ ...locationDraft, name: event.target.value })} style={field} /></label>
            <label style={label}>Timezone<input required maxLength={80} value={locationDraft.timezone} onChange={event => setLocationDraft({ ...locationDraft, timezone: event.target.value })} style={field} /></label>
            <label style={label}>Address line 1<input maxLength={160} value={locationDraft.addressLine1 || ''} onChange={event => setLocationDraft({ ...locationDraft, addressLine1: event.target.value })} style={field} /></label>
            <label style={label}>Address line 2<input maxLength={160} value={locationDraft.addressLine2 || ''} onChange={event => setLocationDraft({ ...locationDraft, addressLine2: event.target.value })} style={field} /></label>
            <label style={label}>City<input maxLength={100} value={locationDraft.city || ''} onChange={event => setLocationDraft({ ...locationDraft, city: event.target.value })} style={field} /></label>
            <label style={label}>State / region<input maxLength={100} value={locationDraft.region || ''} onChange={event => setLocationDraft({ ...locationDraft, region: event.target.value })} style={field} /></label>
            <label style={label}>Postal code<input maxLength={24} value={locationDraft.postalCode || ''} onChange={event => setLocationDraft({ ...locationDraft, postalCode: event.target.value })} style={field} /></label>
            <label style={label}>Country<input maxLength={80} value={locationDraft.country || ''} onChange={event => setLocationDraft({ ...locationDraft, country: event.target.value })} style={field} /></label>
            <label style={label}>Location phone (for Maia)<input type="tel" maxLength={32} value={locationDraft.phone || ''} onChange={event => setLocationDraft({ ...locationDraft, phone: event.target.value })} style={field} /></label>
            <label style={label}>Location email (for Maia)<input type="email" maxLength={254} value={locationDraft.email || ''} onChange={event => setLocationDraft({ ...locationDraft, email: event.target.value })} style={field} /></label>
          </div>
          <div style={toggleRow}>
            <label><input type="checkbox" checked={locationDraft.isPrimary} onChange={event => setLocationDraft({ ...locationDraft, isPrimary: event.target.checked })} /> Primary location</label>
            <label><input type="checkbox" checked={locationDraft.active} onChange={event => setLocationDraft({ ...locationDraft, active: event.target.checked, isPrimary: event.target.checked ? locationDraft.isPrimary : false })} /> Active</label>
          </div>
          <h3>Weekly business hours</h3>
          <p style={{ color: '#706b66', margin: '0 0 10px' }}>{locationDraft.businessHoursConfigured ? (locationDraft.hours.length ? 'Configured operating hours.' : 'Configured as closed all week.') : 'Hours have not been configured; Maia will not infer opening times.'}</p>
          <div style={{ display: 'grid', gap: 8 }}>
            {dayNames.map((name, dayOfWeek) => {
              const hours = locationDraft.hours.find(item => item.dayOfWeek === dayOfWeek);
              return <div key={name} className={styles.hoursRow}>
                <label><input type="checkbox" checked={Boolean(hours)} onChange={event => setDay(dayOfWeek, event.target.checked)} /> {name}</label>
                {hours ? <><input aria-label={`${name} opens`} type="time" value={minuteTime(hours.startMinute)} onChange={event => setHour(dayOfWeek, 'startMinute', event.target.value)} style={field} /><span>to</span><input aria-label={`${name} closes`} type="time" value={minuteTime(hours.endMinute)} onChange={event => setHour(dayOfWeek, 'endMinute', event.target.value)} style={field} /></> : <span style={{ color: '#706b66' }}>Closed</span>}
              </div>;
            })}
          </div>
          {!guidedProfile && <button type="button" onClick={() => void saveLocation()} style={{ ...button, marginTop: 14 }}>Save location &amp; hours</button>}
        </div>
      </details>

      </>}
      {(!setupTask || setupTask === 'knowledge') && <>
      <section id="knowledge" style={{ ...panel, scrollMarginTop: 100 }}>
        <h2 style={{ marginTop: 0 }}>Studio knowledge</h2><p>Tell Maia how you work, in your own words. No separate setup is needed for every question. Prices, deposits, hours, and booking permissions stay in their dedicated settings.</p>
        <label style={label}>Knowledge for artist<select value={selectedArtist} onChange={event=>setSelectedArtist(event.target.value)} style={field}>{config.artists.map(artist=><option key={artist.artistId} value={artist.artistId}>{artist.displayName}</option>)}</select></label>
        {config.rules.map((rule,index)=>rule.artistId===selectedArtist&&rule.visibility==='CLIENT_VISIBLE'?<div key={rule.id||`note-${index}`} style={{marginTop:14}}><textarea aria-label="Studio knowledge note" rows={3} maxLength={1200} value={rule.rule} onChange={event=>patchConfig({rules:config.rules.map((item,i)=>i===index?{...item,rule:event.target.value}:item)})} style={field}/><label><input type="checkbox" checked={rule.active} onChange={event=>patchConfig({rules:config.rules.map((item,i)=>i===index?{...item,active:event.target.checked}:item)})}/> Use this note in future replies</label></div>:null)}
        <button type="button" style={{...secondary,marginTop:12}} onClick={()=>patchConfig({rules:[...config.rules,{artistId:selectedArtist,category:'STUDIO_KNOWLEDGE',rule:'',visibility:'CLIENT_VISIBLE',priority:100,active:true}]})}>Add a note</button>
        {!embeddedTask&&<KnowledgeSuggestions artistId={selectedArtist} onApproved={rule=>setConfig(current=>current?{...current,rules:[...current.rules.filter(item=>item.id!==rule.id),rule]}:current)}/>}
      </section>

      <details style={panel}><summary style={{fontWeight:700,cursor:'pointer'}}>Advanced knowledge controls · optional</summary>
        <div style={sectionHeader}><div><h2 style={{ margin: 0 }}>Policies</h2><p style={{ color: '#706b66' }}>Only Client-visible policies may be shared as facts. Internal rules guide handling and remain separate.</p></div><button type="button" onClick={() => patchConfig({ rules: [...config.rules, { artistId: selectedArtist || config.artists[0]?.artistId || '', category: '', rule: '', visibility: 'CLIENT_VISIBLE', priority: config.rules.length, active: true }] })} style={secondary}>Add policy</button></div>
        {config.rules.map((rule, index) => <div key={rule.id || `rule-${index}`} style={recordRow}>
          <select aria-label="Policy artist" value={rule.artistId} onChange={event => patchConfig({ rules: config.rules.map((item, i) => i === index ? { ...item, artistId: event.target.value } : item) })} style={field}>{config.artists.map(artist => <option key={artist.artistId} value={artist.artistId}>{artist.displayName}</option>)}</select>
          <input aria-label="Policy category" placeholder="Category" maxLength={80} value={rule.category} onChange={event => patchConfig({ rules: config.rules.map((item, i) => i === index ? { ...item, category: event.target.value } : item) })} style={field} />
          <select aria-label="Policy visibility" value={rule.visibility} onChange={event => patchConfig({ rules: config.rules.map((item, i) => i === index ? { ...item, visibility: event.target.value as Visibility } : item) })} style={field}><option value="CLIENT_VISIBLE">Client visible</option><option value="AI_INTERNAL">AI internal</option></select>
          <label><input type="checkbox" checked={rule.active} onChange={event => patchConfig({ rules: config.rules.map((item, i) => i === index ? { ...item, active: event.target.checked } : item) })} /> Active</label>
          <textarea aria-label="Policy text" rows={2} maxLength={1200} value={rule.rule} onChange={event => patchConfig({ rules: config.rules.map((item, i) => i === index ? { ...item, rule: event.target.value } : item) })} style={{ ...field, gridColumn: '1 / -1' }} />
        </div>)}
      </details>

      <details id="studio-faqs" style={panel}><summary>FAQs<span className={styles.summaryNote}>Answers for your website &amp; Maia</span></summary>
        <div style={sectionHeader}><div><h2 style={{ margin: 0 }}>FAQs</h2><p style={{ color: '#706b66' }}>Active questions appear on your public website and help Maia answer clients. Save configuration to publish changes.</p></div><button type="button" onClick={() => patchConfig({ faqs: [...config.faqs, { locationId: null, category: null, question: '', answer: '', active: true, sortOrder: config.faqs.length }] })} style={secondary}>Add FAQ</button></div>
        {config.faqs.map((faq, index) => <div key={faq.id || `faq-${index}`} style={recordRow}>
          <input aria-label="FAQ question" placeholder="Question" maxLength={240} value={faq.question} onChange={event => patchConfig({ faqs: config.faqs.map((item, i) => i === index ? { ...item, question: event.target.value } : item) })} style={field} />
          <input aria-label="FAQ category" placeholder="Category" maxLength={80} value={faq.category || ''} onChange={event => patchConfig({ faqs: config.faqs.map((item, i) => i === index ? { ...item, category: event.target.value } : item) })} style={field} />
          <select aria-label="FAQ location" value={faq.locationId || ''} onChange={event => patchConfig({ faqs: config.faqs.map((item, i) => i === index ? { ...item, locationId: event.target.value || null } : item) })} style={field}><option value="">All locations</option>{locations.filter(location => location.active).map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
          <label><input type="checkbox" checked={faq.active} onChange={event => patchConfig({ faqs: config.faqs.map((item, i) => i === index ? { ...item, active: event.target.checked } : item) })} /> Active</label>
          <textarea aria-label="FAQ answer" rows={3} maxLength={1200} value={faq.answer} onChange={event => patchConfig({ faqs: config.faqs.map((item, i) => i === index ? { ...item, answer: event.target.value } : item) })} style={{ ...field, gridColumn: '1 / -1' }} />
        </div>)}
      </details>

      <details style={panel}><summary style={{fontWeight:700,cursor:'pointer'}}>Aftercare instructions · optional</summary>
        <div style={sectionHeader}><div><h2 style={{ margin: 0 }}>Aftercare</h2><p style={{ color: '#706b66' }}>Use client-specific studio instructions; categories and service types are free-form.</p></div><button type="button" onClick={() => patchConfig({ aftercare: [...config.aftercare, { locationId: null, serviceType: null, category: null, title: '', instructions: '', active: true, sortOrder: config.aftercare.length }] })} style={secondary}>Add aftercare</button></div>
        {config.aftercare.map((item, index) => <div key={item.id || `aftercare-${index}`} style={recordRow}>
          <input aria-label="Aftercare title" placeholder="Title" maxLength={160} value={item.title} onChange={event => patchConfig({ aftercare: config.aftercare.map((entry, i) => i === index ? { ...entry, title: event.target.value } : entry) })} style={field} />
          <input aria-label="Service type" placeholder="Service type" maxLength={80} value={item.serviceType || ''} onChange={event => patchConfig({ aftercare: config.aftercare.map((entry, i) => i === index ? { ...entry, serviceType: event.target.value } : entry) })} style={field} />
          <input aria-label="Aftercare category" placeholder="Category" maxLength={80} value={item.category || ''} onChange={event => patchConfig({ aftercare: config.aftercare.map((entry, i) => i === index ? { ...entry, category: event.target.value } : entry) })} style={field} />
          <label><input type="checkbox" checked={item.active} onChange={event => patchConfig({ aftercare: config.aftercare.map((entry, i) => i === index ? { ...entry, active: event.target.checked } : entry) })} /> Active</label>
          <textarea aria-label="Aftercare instructions" rows={4} maxLength={2000} value={item.instructions} onChange={event => patchConfig({ aftercare: config.aftercare.map((entry, i) => i === index ? { ...entry, instructions: event.target.value } : entry) })} style={{ ...field, gridColumn: '1 / -1' }} />
        </div>)}
      </details>

      </>}
      {(!setupTask || setupTask === 'receptionist') && <ReceptionistPanel id="receptionist" className={guidedReceptionist ? styles.profileCard : undefined} style={{...panel,scrollMarginTop:100}} ref={node=>{if(node instanceof HTMLDetailsElement && window.location.hash==='#receptionist'){node.open=true;if(!embeddedTask)node.scrollIntoView();}}}>{!guidedReceptionist && <><summary style={{fontWeight:700,cursor:'pointer'}}>Artist permissions &amp; Maia preferences</summary>
        <div style={sectionHeader}><div><h2 style={{ margin: 0 }}>Artist &amp; AI receptionist</h2><p style={{ color: '#706b66' }}>Artist ownership and receptionist settings remain artist-scoped.</p></div><button type="button" onClick={() => setAddingArtist(value => !value)} style={secondary}>{addingArtist ? 'Cancel' : 'Add artist'}</button></div>
        {addingArtist && <div style={{ ...panel, padding: 14 }}><div style={grid}><label style={label}>Artist display name<input form="artist-create-form" required minLength={2} maxLength={120} value={newArtistName} onChange={event => setNewArtistName(event.target.value)} style={field} /></label><label style={label}>Public bio<textarea form="artist-create-form" maxLength={1200} rows={2} value={newArtistBio} onChange={event => setNewArtistBio(event.target.value)} style={field} /></label></div><button form="artist-create-form" type="submit" disabled={saving} style={{ ...button, marginTop: 10 }}>{saving ? 'Creating…' : 'Create artist'}</button></div>}</>}
        <label style={label}>{guidedReceptionist ? 'Provider' : 'Artist profile'}
          <select value={selectedArtist} onChange={event => setSelectedArtist(event.target.value)} style={field}>{config.artists.map(artist => <option key={artist.artistId} value={artist.artistId}>{artist.displayName}</option>)}</select>
        </label>
        {activeArtist && <>

          {guidedReceptionist ? <fieldset className={styles.permissions}>
            <legend>What Maia can do</legend>
            {permissions.map(({ key, title, description, disabled }) => <label key={key}>
              <input type="checkbox" role="switch" disabled={disabled} checked={activeArtist[key]}
                aria-labelledby={`permission-${key}`} aria-describedby={`permission-${key}-help`}
                onChange={event => updateArtist({ [key]: event.target.checked })}/>
              <span><strong id={`permission-${key}`}>{title}</strong><small id={`permission-${key}-help`}>{description}</small></span>
            </label>)}
          </fieldset> : <div style={toggleRow}>
            <label><input type="checkbox" disabled={user.role!=='OWNER'} checked={activeArtist.requiresSupervisorApproval} onChange={event => updateArtist({ requiresSupervisorApproval: event.target.checked })} /> Requires owner approval (apprentice)</label>
            <label><input type="checkbox" checked={activeArtist.bookingEnabled} onChange={event => updateArtist({ bookingEnabled: event.target.checked })} /> Booking enabled</label>
            {features?.aiReplies&&<label><input type="checkbox" checked={activeArtist.receptionistEnabled} onChange={event => updateArtist({ receptionistEnabled: event.target.checked })} /> Receptionist enabled</label>}
          </div>}
          {guidedReceptionist && <p>Review the starter text below. Saving uses the text shown for this provider.</p>}
          <div className={guidedReceptionist ? styles.profileGrid : undefined} style={guidedReceptionist ? undefined : { ...grid, marginTop: 14 }}>
            {!guidedReceptionist && <label style={label}>Artist display name<input maxLength={120} value={activeArtist.displayName} onChange={event => updateArtist({ displayName: event.target.value })} style={field} /></label>}
            <label style={{ ...label, gridColumn: '1 / -1' }}>Public bio{guidedReceptionist && <small>Clients can see this on your website.</small>}<textarea maxLength={1200} rows={guidedReceptionist ? 2 : 3} value={activeArtist.bio || ''} onChange={event => updateArtist({ bio: event.target.value })} style={field} /></label>
            {features?.aiReplies&&<label style={label}>Response length<select value={activeArtist.responseLength} onChange={event => updateArtist({ responseLength: event.target.value as ResponseLength })} style={field}><option value="SHORT">Short</option><option value="STANDARD">Standard</option><option value="DETAILED">Detailed</option></select></label>}
            {features?.aiReplies&&<label style={label}>Tone<select value={activeArtist.receptionistTone} onChange={event => updateArtist({ receptionistTone: event.target.value as Tone })} style={field}><option value="WARM">Warm</option><option value="PROFESSIONAL">Professional</option><option value="FRIENDLY">Friendly</option></select></label>}
            {features?.aiReplies&&<label style={{ ...label, gridColumn: '1 / -1' }}>{guidedReceptionist ? 'How Maia says hello' : 'Greeting guidance'}<textarea maxLength={240} rows={2} value={activeArtist.receptionistGreeting || ''} onChange={event => updateArtist({ receptionistGreeting: event.target.value })} style={field} /></label>}
            {features?.aiReplies && <fieldset style={{ gridColumn: '1 / -1' }}>
              <legend>Reply voice presets</legend>
              <p>Apply a preset to the instructions below, then save your settings.</p>
              {(Object.keys(replyVoicePresets) as Array<keyof typeof replyVoicePresets>).map(voice => {
                const instructions = withReplyVoice(activeArtist.receptionistInstructions, voice);
                return <button key={voice} type="button" style={button}
                  disabled={instructions.length > 1200}
                  title={instructions.length > 1200 ? 'Shorten the existing instructions before applying a preset' : undefined}
                  onClick={() => updateArtist({ receptionistInstructions: instructions })}>
                  {voice}
                </button>;
              })}
            </fieldset>}
            {features?.aiReplies&&<label style={{ ...label, gridColumn: '1 / -1' }}>{guidedReceptionist ? 'What Maia should keep in mind' : 'Additional instructions'}<textarea maxLength={1200} rows={4} value={activeArtist.receptionistInstructions || ''} onChange={event => updateArtist({ receptionistInstructions: event.target.value })} style={field} />{!guidedReceptionist && <small>Used as bounded configuration data. It cannot override safety, tenant, compliance, or confirmation requirements.</small>}</label>}
          </div>
        </>}
      </ReceptionistPanel>}
      {!footerSave && <button type="submit" disabled={saving || (user.role === 'OWNER' && !industry)} style={{ ...button, marginTop: 18 }}>{saving ? 'Saving…' : 'Save configuration'}</button>}
      </fieldset>
    </form>
    {footerSave && feedback}
  </Container>;
}

const sectionHeader = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' as const };
const toggleRow = { display: 'flex', gap: 18, flexWrap: 'wrap' as const, marginTop: 14, fontSize: 13 };
const recordRow = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, borderTop: '1px solid #eee', padding: '14px 0' };
