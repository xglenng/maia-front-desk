'use client';

import { useEffect, useRef, useState } from 'react';
import { buildOnboardingReadiness } from '@/packages/onboarding/readiness';
import { availableSetupScreens, setupScreen, setupStages, setupTaskHref, stageComplete, visibleStageChecks } from '@/packages/onboarding/wizard';
import type { IndustrySettingsValue } from '@/packages/onboarding/industry';
import {usePlanFeatures} from '@/components/plan-features';
import { useSession } from '@/components/session-gate';
import IndustrySettings from '@/components/industry-settings';
import styles from './setup-wizard.module.css';
import dynamic from 'next/dynamic';
import MessagingRegistration from '@/components/sms/toll-free-registration';
import StudioSettings from '../settings/studio/studio-settings';
import {websiteSetupHref} from '@/packages/onboarding/website-setup-policy';
import {readSetupPosition,saveSetupPosition} from '@/packages/onboarding/position';
const inlineSetups={
 services:dynamic(()=>import('../settings/services/setup-content')),
 artist:dynamic(()=>import('../settings/team/setup-content')),
 scheduling:dynamic(()=>import('../settings/scheduling/setup-content')),
 payments:dynamic(()=>import('../settings/payments/setup-content')),
 social:dynamic(()=>import('../channels/setup-content')),
};

type Readiness = ReturnType<typeof buildOnboardingReadiness>;
const statusLabels = { COMPLETE: 'Complete', IN_PROGRESS: 'Setup needed', NOT_STARTED: 'Not started', BLOCKED: 'Needs attention', OPTIONAL: 'Optional' };

export function ReadinessPanel({ onScreenChange,children }: { onScreenChange?: () => void;children?:React.ReactNode }) {
  const user = useSession();
  const features=usePlanFeatures();
  const savedIndustry=useRef<IndustrySettingsValue|null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [positionReady,setPositionReady]=useState(false);
  const [embeddedSaving,setEmbeddedSaving]=useState(false);
  const embeddedDirty=useRef(false);
  const pendingNext=useRef<ReturnType<typeof availableSetupScreens>[number]|null>(null);
  const [selection, setSelection] = useState<{ stage: string | null; item: string | null }>({ stage: 'studio', item: null });
  const [refresh, setRefresh] = useState(0);
  const [industry, setIndustry] = useState<IndustrySettingsValue | null>(null);
  const [formCapabilities, setFormCapabilities] = useState({ consent: true });
  const dirty = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const restore = () => {
      const query = new URLSearchParams(window.location.search);
      const saved=user?readSetupPosition(user):null;
      setSelection(query.has('step')?{stage:query.get('step'),item:query.get('item')}:{stage:saved?.stage||'studio',item:saved?.item||null});
      setPositionReady(true);
      onScreenChange?.();
    };
    restore();
    const update = () => setRefresh(value => value + 1);
    window.addEventListener('popstate', restore);
    window.addEventListener('focus', update);
    window.addEventListener('maia-industry-settings', update);
    window.addEventListener('maia-bookable-hours-saved', update);
    return () => { window.removeEventListener('popstate', restore); window.removeEventListener('focus', update); window.removeEventListener('maia-industry-settings', update); window.removeEventListener('maia-bookable-hours-saved', update); };
  }, [user?.id,user?.organization_id]);

  useEffect(() => {
    let current = true;
    setLoading(true); setError('');
    Promise.all([fetch('/api/onboarding/readiness', { cache: 'no-store' }), fetch('/api/studio/industry', { cache: 'no-store' })])
      .then(async ([response, industryResponse]) => {
        const [body, industryBody] = await Promise.all([response.json(), industryResponse.json()]);
        if (!response.ok) throw Error(body.error || 'Unable to load studio setup.');
        if (!industryResponse.ok) throw Error(industryBody.error || 'Unable to load business preferences.');
        if (current) {
          setReadiness(body.readiness as Readiness);
          savedIndustry.current=industryBody.settings;
          if (!dirty.current) setIndustry(industryBody.settings);
          setFormCapabilities({ consent: industryBody.settings.consentFormsEnabled&&features?.consentForms===true });
        }
      }).catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Unable to load studio setup.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [refresh,features?.consentForms]);

  const screens = availableSetupScreens(formCapabilities);
  const screen = setupScreen(selection.stage, selection.item, formCapabilities);
  const index = screens.findIndex(item => item.id === screen.id);
  const stage = setupStages.find(item => item.id === screen.stage)!;
  const websiteReady=Boolean(readiness?.websiteSetup.hasServices&&readiness.websiteSetup.hasAvailability);
  const check = readiness && visibleStageChecks(stage, readiness.steps).find(item => item.id === screen.id);
  const completed = readiness ? setupStages.filter(item => stageComplete(item, readiness.steps)).length : 0;
  const taskHref = (href: string) => setupTaskHref(href, screen.stage, screen.id);

  const studioTask=['studio_profile','knowledge','receptionist'].includes(screen.id)?screen.id as 'studio_profile'|'knowledge'|'receptionist':null;
  const InlineSetup=inlineSetups[screen.id as keyof typeof inlineSetups];
  useEffect(()=>{
    if(!user||!positionReady||!readiness)return;
    saveSetupPosition(user,{stage:screen.stage,item:screen.id});
    const url=new URL(window.location.href);url.searchParams.set('step',screen.stage);url.searchParams.set('item',screen.id);
    window.history.replaceState({},'',url);
  },[user?.id,user?.organization_id,positionReady,Boolean(readiness),screen.id,screen.stage]);

  async function navigate(next: typeof screens[number], save = true, saved=false) {
    if (!next||saving||embeddedSaving&&!saved) return;
    if(save&&(studioTask||screen.id==='scheduling')&&embeddedDirty.current&&!saved){
      pendingNext.current=next;
      (document.getElementById(studioTask?'studio-config-form':'guided-bookable-hours') as HTMLFormElement|null)?.requestSubmit();
      return;
    }
    if(!save&&embeddedDirty.current&&!saved&&!window.confirm('Leave this step without saving your latest changes?'))return;
    embeddedDirty.current=false;pendingNext.current=null;
    if(!save&&dirty.current){dirty.current=false;if(savedIndustry.current)setIndustry(savedIndustry.current);}
    setActionError('');
    if (save && (dirty.current || screen.id === 'specialties') && industry && user?.role === 'OWNER') {
      setSaving(true);
      try {
        const response = await fetch('/api/studio/industry', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(industry) });
        const data = await response.json();
        if (!response.ok) throw Error(data.error || 'Unable to save your business specialties.');
        dirty.current = false;
        setIndustry(data.settings);
        savedIndustry.current=data.settings;
        setFormCapabilities({ consent: data.settings.consentFormsEnabled&&features?.consentForms===true });
        window.dispatchEvent(new Event('maia-industry-settings'));
      } catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Unable to save. Please try again.'); setSaving(false); return; }
      setSaving(false);
    }
    const url = new URL(window.location.href);
    url.searchParams.set('step', next.stage); url.searchParams.set('item', next.id);
    window.history.pushState({}, '', url);
    setSelection({ stage: next.stage, item: next.id });
    onScreenChange?.();
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: 'start' });
  }

  const footerSave = screen.id === 'studio_profile' || screen.id === 'receptionist';
  const actionsDisabled = saving || embeddedSaving || loading || !readiness || Boolean(error);

  return <section className={styles.wizard} aria-label="Guided studio setup">
    <div className={styles.progressLabel}><strong>Step {index + 1} of {screens.length}</strong><span>{completed} of {setupStages.length} sections ready</span></div>
    <nav className={styles.steps} aria-label="Setup sections">{setupStages.map(item => <button type="button" key={item.id} disabled={saving||embeddedSaving} aria-current={item.id === screen.stage ? 'step' : undefined} onClick={() => void navigate(screens.find(entry => entry.stage === item.id)!)}>{item.title}</button>)}</nav>
    <div className={styles.progress} role="progressbar" aria-label="Studio setup readiness" aria-valuemin={0} aria-valuemax={setupStages.length} aria-valuenow={completed}><span style={{ width: `${completed / setupStages.length * 100}%` }}/></div>
    <header className={styles.heading}><span>{stage.title}</span><h2 ref={title} tabIndex={-1}>{screen.title}</h2><p>{screen.description}</p></header>
    {loading && <p role="status">Checking saved settings…</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" onClick={() => setRefresh(value => value + 1)}>Try again</button></div>}
    {readiness && !error && <>
      {screen.id === 'specialties' && industry && <IndustrySettings mode="embedded" compact settings={industry} onChange={next => { dirty.current = true; setIndustry(next); }} disabled={user?.role !== 'OWNER' || saving} saveVersion={0}/>}
      {studioTask?<div className={styles.embedded} onChangeCapture={()=>{embeddedDirty.current=true;}}><StudioSettings key={screen.id} embeddedTask={studioTask} onSavingChange={setEmbeddedSaving} onSaved={intent=>{embeddedDirty.current=false;const next=intent==='continue'?screens[index+1]:intent==='save'?null:pendingNext.current;pendingNext.current=null;setRefresh(value=>value+1);if(next)void navigate(next,false,true);}}/></div>:screen.id==='scheduling'?<div className={styles.embedded}><inlineSetups.scheduling embedded
        onDirty={value=>{embeddedDirty.current=value;}} onSaving={setEmbeddedSaving}
        canSwitch={()=>{
          if(embeddedDirty.current&&!window.confirm('Switch providers and discard unsaved hours?'))return false;
          embeddedDirty.current=false;pendingNext.current=null;
          return true;
        }}
        onSaved={manual=>{
          embeddedDirty.current=false;
          const next=manual?null:pendingNext.current;
          pendingNext.current=null;
          if(next)void navigate(next,false,true);
        }}/></div>:InlineSetup?<div className={styles.embedded}><InlineSetup key={screen.id} embedded/></div>:screen.id === 'waivers' ? <div className={styles.choices}>
        <a className={styles.choice} href={taskHref('/waivers/new?setup=consent')}><span className={styles.choiceIcon} aria-hidden="true">+</span><span><strong>Create a new consent form</strong><small>Start with an industry-specific template or build your own. Review and edit it before saving.</small></span><span aria-hidden="true">›</span></a>
        <a className={styles.choice} href={taskHref('/waivers?setup=connect')}><span className={styles.choiceIcon} aria-hidden="true">↗</span><span><strong>Connect an existing form</strong><small>Use a hosted form link or connect Jotform. Your original form stays with its provider.</small></span><span aria-hidden="true">›</span></a>
        {check?.status === 'COMPLETE' && <p className={styles.complete}>Consent setup is already complete. <a href={taskHref('/waivers')}>Review saved forms</a></p>}
      </div> : screen.id === 'website' ? <div className={styles.choices}>
        {!websiteReady && <>
          <p>Save at least one service and bookable hours for a provider who offers it before starting website setup.</p>
          {!readiness.websiteSetup.hasServices&&<a href="/onboarding?step=studio&amp;item=services">Add services and prices</a>}
          {!readiness.websiteSetup.hasAvailability&&<a href="/onboarding?step=calendar&amp;item=scheduling">Set bookable hours</a>}
        </>}
      </div> : screen.id === 'sms' && user?.role === 'OWNER' ? <div className={styles.embedded}>
        <div className={styles.task}>
          <MessagingRegistration key={user.organization_id} managed inOnboarding onBusyChange={setEmbeddedSaving}
            onQueued={()=>setRefresh(value=>value+1)}/>
        </div>
        <details className={styles.task}>
          <summary>Existing number and advanced SMS setup</summary>
          {children}
        </details>
      </div> : check && <article className={styles.task}>
        <div className={styles.taskTitle}><strong>{check.title}</strong><span>{statusLabels[check.status]}</span></div>
        <p>{check.description}</p>
        {check.blockers.length > 0 && <ul>{[...new Set(check.blockers)].map(blocker => <li key={blocker}>{blocker}</li>)}</ul>}
        {check.id === 'go_live' ? <><p>{readiness.readyForCoreGoLive ? 'Your core setup is ready.' : 'Finish the required settings shown above.'}</p><div className={styles.actions}>{readiness.steps.filter(item => ['studio_profile', 'artist', 'services', 'receptionist'].includes(item.id) && item.status !== 'COMPLETE').map(item => <a key={item.id} href={taskHref(item.href)}>Fix {item.title.toLowerCase()}</a>)}</div></> : check.id === 'sms' ? children : <a href={taskHref(check.href)}>{check.status === 'COMPLETE' ? 'Review settings' : 'Open setup'}</a>}
      </article>}
    </>}
    {actionError && <p role="alert" className={styles.error}>{actionError}</p>}
    <footer className={`${styles.footer} ${footerSave ? styles.profileFooter : ''}`}>
      {index === 0 ? <a href="/">Back to dashboard</a> :
        <button type="button" disabled={saving || embeddedSaving} onClick={() => void navigate(screens[index - 1], false)}>Back</button>}
      <div>
        {index < screens.length - 1 ? <>
          <button type="button" disabled={actionsDisabled} onClick={() => void navigate(screens[index + 1], false)}>Skip for now</button>
          {footerSave && <button type="submit" form="studio-config-form" value="save" disabled={actionsDisabled}>Save</button>}
          {footerSave ?
            <button type="submit" form="studio-config-form" value="continue" className={styles.primary} disabled={actionsDisabled}>{embeddedSaving ? 'Saving…' : 'Continue'}</button> :
            screen.id === 'website' ?
              (websiteReady && !actionsDisabled && <a className={styles.primary} href={websiteSetupHref}>Start website setup</a>) :
              <button type="button" className={styles.primary} disabled={actionsDisabled} onClick={() => void navigate(screens[index + 1])}>{saving || embeddedSaving ? 'Saving…' : 'Continue'}</button>}
        </> : <a className={styles.primary} href="/">Return to dashboard</a>}
      </div>
    </footer>
    <p className={styles.footnote}>Progress reflects saved settings. Skipping a step does not mark it complete or activate messaging.</p>
  </section>;
}
