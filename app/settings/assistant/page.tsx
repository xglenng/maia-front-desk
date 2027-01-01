'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useSession } from '@/components/session-gate';
import type { ReplyVoice } from '@/packages/studio/reply-voice';
import styles from './assistant.module.css';

type Mode = 'DRAFT' | 'ASSISTED';
type Settings = { mode: Mode | null; voice: ReplyVoice | null; artistCount: number; aiAvailable: boolean };

const modes = [
  { value: 'DRAFT', label: 'Draft for review', description: 'Maia prepares a reply in Inbox for your team to review and send.' },
  { value: 'ASSISTED', label: 'Send automatically', description: 'Maia can send replies on eligible channels when AI assistance is on.' },
] as const;

const voices = [
  { value: 'First person', label: 'Studio voice', example: '“I can help you find the right service. What are you looking for?”' },
  { value: 'Shop assistant', label: 'Shop assistant', example: '“I’m Maia, the studio’s assistant. I can help you find the right service.”' },
] as const;

export default function AssistantSettings() {
  const user = useSession();
  const owner = user?.role === 'OWNER';
  const [settings, setSettings] = useState<Settings | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [voice, setVoice] = useState<ReplyVoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [backToInbox, setBackToInbox] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('from') !== 'inbox') return;
    const returnParams = new URLSearchParams({ restore: 'assistant' });
    const conversationId = params.get('conversationId');
    if (conversationId && /^[0-9a-f-]{36}$/i.test(conversationId)) returnParams.set('conversationId', conversationId);
    const filter = params.get('filter');
    if (filter) returnParams.set('filter', filter);
    setBackToInbox(`/inbox?${returnParams}`);
  }, []);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    fetch('/api/ai/assistant', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error('Unable to load assistant settings.');
        const data: Settings = await response.json();
        if (controller.signal.aborted) return;
        setSettings(data);
        setMode(data.mode);
        setVoice(data.voice);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load assistant settings. Refresh to try again.'); });
    return () => controller.abort();
  }, [owner, user?.organization_id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings?.aiAvailable || !mode || !voice || saving) return;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const response = await fetch('/api/ai/assistant', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, voice }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Unable to save assistant settings.');
      setSettings({ ...settings, mode, voice });
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save assistant settings.');
    } finally {
      setSaving(false);
    }
  }

  const canEdit = Boolean(settings?.aiAvailable && settings.artistCount);
  const changed = mode !== settings?.mode || voice !== settings?.voice;

  return (
    <main className={styles.page}>
      <a href={backToInbox ?? "/settings"}>← {backToInbox ? "Inbox" : "Settings"}</a>
      <h1>AI assistant</h1>
      <p>Choose how Maia replies and how it sounds when helping your clients.</p>
      {!owner && user && <p>Only studio owners can change these settings.</p>}
      {owner && !settings && !error && <p role="status">Loading assistant settings…</p>}
      {settings && !settings.aiAvailable && <p>Reply settings require Maia AI. <a href="/settings/billing">View plans</a></p>}
      {settings && !settings.artistCount && <p>Add an active artist before setting up Maia.</p>}
      {settings && <form onSubmit={save}>
        <fieldset className={styles.section} disabled={!canEdit || saving}>
          <legend>Reply mode</legend>
          {modes.map(option => <label key={option.value} className={styles.option}>
            <input type="radio" name="mode" checked={mode === option.value} onChange={() => { setMode(option.value); setSaved(false); }} required />
            <span><strong>{option.label}</strong><small>{option.description}</small></span>
          </label>)}
          <p>Conversation overrides and required owner review still apply.</p>
        </fieldset>
        <fieldset className={styles.section} disabled={!canEdit || saving}>
          <legend>Reply voice</legend>
          {voices.map(option => <label key={option.value} className={styles.option}>
            <input type="radio" name="voice" checked={voice === option.value} onChange={() => { setVoice(option.value); setSaved(false); }} required />
            <span><strong>{option.label}</strong><small>{option.example}</small></span>
          </label>)}
          <p>Studio voice uses your shop’s point of view. Maia identifies itself honestly if asked.</p>
        </fieldset>
        <p>Saving applies these defaults to the studio’s current active artist profiles.</p>
        {mode === 'ASSISTED' && <p>Saving Automatic allows eligible future messages to receive a reply without review.</p>}
        <button type="submit" className={styles.save} disabled={!canEdit || !mode || !voice || !changed || saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
        {saved && <p role="status">Assistant settings saved.</p>}
      </form>}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
