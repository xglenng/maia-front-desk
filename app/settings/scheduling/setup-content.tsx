'use client';

import { useEffect, useState } from 'react';
import './setup-content.css';
import BookableHoursDialog, { BookableHoursEditor } from '@/components/bookable-hours-dialog';
import {selectedArtistId} from '@/packages/studio/artist-selection';
import { useSession } from '@/components/session-gate';

type Artist = { id: string; displayName: string };
type SchedulingData = { provider: string };

const field = { width: '100%', boxSizing: 'border-box' as const, padding: 11, border: '1px solid #d9d3cc', borderRadius: 7, font: 'inherit' };
const panel = { background: '#fff', border: '1px solid #e4dfda', borderRadius: 8, padding: 18, marginTop: 14 };
const label = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 };

async function readJson(response: Response) {
  const payload = await response.json();
  if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Unable to complete scheduling request.');
  return payload;
}

export default function SchedulingSettingsPage({embedded=false,onDirty,onSaving,onSaved,canSwitch}:{embedded?:boolean;onDirty?:(dirty:boolean)=>void;onSaving?:(busy:boolean)=>void;onSaved?:(manual?:boolean)=>void;canSwitch?:()=>boolean}={}) {
 const Container=embedded?'section':'main';
  const user = useSession();
  const organizationId = user?.organization_id || '';
  const [artists, setArtists] = useState<Artist[]>([]);
  const [artistId, setArtistId] = useState('');
  const [data, setData] = useState<SchedulingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [hoursOpen,setHoursOpen]=useState(false);

  useEffect(() => {
    if (!organizationId) return;
    fetch(`/api/ai/settings?scope=studio-settings&organizationId=${encodeURIComponent(organizationId)}`, { cache: 'no-store' })
      .then(readJson)
      .then(result => {
        const available = result.artists as Artist[];
        setArtists(available);
        setArtistId(current => selectedArtistId(available,new URLSearchParams(window.location.search).get('artistId'),current));
      })
      .catch(reason => setError(reason instanceof Error ? reason.message : 'Unable to load artists.'));
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId || !artistId) {
      setData(null);
      return;
    }
    let current = true;
    setLoading(true);
    setData(null);
    setError('');
    const query = `organizationId=${encodeURIComponent(organizationId)}&artistId=${encodeURIComponent(artistId)}`;
    fetch(`/api/scheduling?${query}`, { cache: 'no-store' })
      .then(readJson)
      .then(result => { if (current) setData(result as SchedulingData); })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Unable to load scheduling settings.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [organizationId, artistId]);

  async function patch(body: Record<string, unknown>) {
    if (!organizationId || !artistId) return null;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      return await readJson(await fetch('/api/scheduling', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId, artistId, ...body }),
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save scheduling settings.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function useMaiaScheduling() {
    const result = await patch({ action: 'DISCONNECT' });
    if (result?.disconnected) { setData({ provider: 'MAIA' }); setNotice('Maia scheduling is active. Existing appointments and payment settings are unchanged.'); }
  }

  function hoursSaved(manual?:boolean) {
    setHoursOpen(false);
    setNotice('Bookable hours saved.');
    onSaved?.(manual);
    window.dispatchEvent(new Event('maia-bookable-hours-saved'));
  }

  if (!user) return null;

  return <Container className="scheduling-settings" style={{ maxWidth: 1000, margin: '0 auto', padding: '38px 20px 80px', color: '#181716' }}>
    {!embedded && <a href="/settings">← Settings</a>}
    <h1>{embedded ? 'Add bookable hours' : 'Scheduling'}</h1>
    {!embedded&&<p>Manage appointments and availability in Maia. Square and Stripe process payments separately.</p>}
    <section style={panel}><label style={label}>Artist / provider
      <select value={artistId} disabled={!artists.length || busy} onChange={event => { if (canSwitch && !canSwitch()) return; setData(null); setArtistId(event.target.value); setHoursOpen(false); setNotice(''); }} style={field}>
        <option value="">Select a provider</option>{artists.map(artist => <option key={artist.id} value={artist.id}>{artist.displayName}</option>)}
      </select>
    </label></section>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {loading ? <p>Loading scheduling settings…</p> : data && <section className={embedded ? "weekly-hours-panel" : undefined} style={panel}>
      {!embedded&&<h2>Maia scheduling</h2>}
      {data.provider === 'MAIA' ? (!embedded && <p>Choose your working days and times. Leave days out to keep them closed.</p>) : <><p>This artist has a legacy external scheduling connection. Switch to Maia to manage availability here. Existing appointments are preserved.</p><button type="button" className="scheduling-secondary" disabled={busy} onClick={() => void useMaiaScheduling()}>Use Maia scheduling</button></>}
      {embedded && data.provider === 'MAIA' && <BookableHoursEditor key={artistId} artistId={artistId}
        artistName={artists.find(artist=>artist.id===artistId)?.displayName||'Provider'}
        onDirty={onDirty} onSaving={value => { setBusy(value); onSaving?.(value); }} onSaved={hoursSaved}/>}
      {!embedded && <p><button type="button" className="bookable-hours-trigger" disabled={busy||data.provider!=='MAIA'} onClick={()=>setHoursOpen(true)}>Add bookable hours</button></p>}
      {!embedded&&<p><a href="/settings/services">Manage Maia services &amp; pricing →</a></p>}
      {!embedded&&<p><a href="/settings/payments">Manage payment processing →</a></p>}
    </section>}
    {hoursOpen&&artistId&&<BookableHoursDialog key={artistId} artistId={artistId} artistName={artists.find(artist=>artist.id===artistId)?.displayName||'Provider'} onClose={()=>setHoursOpen(false)} onSaved={hoursSaved}/>}
  </Container>;
}
