'use client';

import { FormEvent, useEffect, useState } from 'react';
import {field, labelStyle, panel, primaryButton, secondaryButton, formGrid, serviceRow, statusLabel, alert, noticeStyle, catalogIconButton} from '@/components/catalog-styles';
import ReplyModal from '@/components/reply-modal';
import '@/components/catalog-editor-modal.css';
import UiIcon from '@/components/ui-icon';
import ServiceImport from './service-import';
import { useSession } from '@/components/session-gate';

type Artist = { id: string; displayName: string };
type PricingType = 'FLAT' | 'HOURLY' | 'QUOTE';
type DepositType = 'NONE' | 'FIXED' | 'PERCENT';
type PaymentProvider = 'SQUARE' | 'STRIPE' | 'VENMO_MANUAL';
type Service = {
  id: string;
  artistId: string;
  serviceType: string;
  category: string | null;
  name: string;
  description: string | null;
  durationMinutes: number;
  pricingType: PricingType;
  basePriceCents: number | null;
  hourlyRateCents: number | null;
  startingAt: boolean;
  depositType: DepositType;
  depositAmountCents: number | null;
  depositPercent: number | null;
  paymentProvider: PaymentProvider;
  requiresConsultation: boolean;
  requiresArtistApproval: boolean;
  active: boolean;
  sortOrder: number;
};
type Draft = {
  serviceType: string;
  category: string;
  name: string;
  description: string;
  durationMinutes: string;
  pricingType: PricingType;
  basePrice: string;
  hourlyRate: string;
  startingAt: boolean;
  depositType: DepositType;
  depositAmount: string;
  depositPercent: string;
  paymentProvider: PaymentProvider;
  requiresConsultation: boolean;
  requiresArtistApproval: boolean;
  active: boolean;
  sortOrder: string;
};

const blankDraft: Draft = {
  serviceType: '', category: '', name: '', description: '', durationMinutes: '30',
  pricingType: 'FLAT', basePrice: '', hourlyRate: '', startingAt: false,
  depositType: 'NONE', depositAmount: '', depositPercent: '', paymentProvider: 'SQUARE',
  requiresConsultation: false, requiresArtistApproval: false, active: true, sortOrder: '0',
};

function centsToInput(cents: number | null) {
  return cents == null ? '' : (cents / 100).toFixed(2);
}

function dollarsToCents(value: string): number | null | undefined {
  const normalized = value.trim();
  if (!normalized) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return undefined;
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(`${whole}${(fraction + '00').slice(0, 2)}`);
  return Number.isSafeInteger(cents) ? cents : undefined;
}

function formatPrice(service: Service) {
  if (service.pricingType === 'QUOTE') return 'By quote';
  const cents = service.pricingType === 'HOURLY' ? service.hourlyRateCents : service.basePriceCents;
  if (cents == null) return 'Price not configured';
  const amount = `$${(cents / 100).toFixed(2)}${service.pricingType === 'HOURLY' ? '/hr' : ''}`;
  return service.startingAt ? `From ${amount}` : amount;
}

function toDraft(service?: Service): Draft {
  if (!service) return { ...blankDraft };
  return {
    serviceType: service.serviceType,
    category: service.category || '',
    name: service.name,
    description: service.description || '',
    durationMinutes: service.durationMinutes === 0 ? '' : String(service.durationMinutes),
    pricingType: service.pricingType,
    basePrice: centsToInput(service.basePriceCents),
    hourlyRate: centsToInput(service.hourlyRateCents),
    startingAt: service.startingAt,
    depositType: service.depositType,
    depositAmount: centsToInput(service.depositAmountCents),
    depositPercent: service.depositPercent == null ? '' : String(service.depositPercent),
    paymentProvider: service.paymentProvider,
    requiresConsultation: service.requiresConsultation,
    requiresArtistApproval: service.requiresArtistApproval,
    active: service.active,
    sortOrder: String(service.sortOrder),
  };
}

async function responseData(response: Response) {
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value.error === 'string' ? value.error : 'Request failed. Check the service details and try again.');
  return value;
}

export default function ServicesSettingsPage({embedded=false}:{embedded?:boolean}={}) {
 const Container=embedded?'section':'main';
  const user = useSession();
  const organizationId = user?.organization_id || '';
  const [artists, setArtists] = useState<Artist[]>([]);
  const [artistId, setArtistId] = useState('');
  const [search, setSearch] = useState('');
  const [services, setServices] = useState<Service[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ ...blankDraft });
  const [loadingArtists, setLoadingArtists] = useState(true);
  const [loadingServices, setLoadingServices] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [importRevision, setImportRevision] = useState(0);


  useEffect(() => {
    if (!organizationId) return;
    let current = true;
    setLoadingArtists(true);
    fetch(`/api/ai/settings?organizationId=${encodeURIComponent(organizationId)}`, { cache: 'no-store' })
      .then(responseData)
      .then(data => {
        if (!current) return;
        const loaded = data.artists as Artist[];
        setArtists(loaded);
        const ownArtist = loaded.find(artist => artist.id === data.defaultArtistId);
        setArtistId(ownArtist?.id || '');
        if (!ownArtist) setError('Your account needs a linked artist profile before you can manage services.');
      })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Unable to load artists.'); })
      .finally(() => { if (current) setLoadingArtists(false); });
    return () => { current = false; };
  }, [organizationId]);

  useEffect(() => {
    if (!artistId) return;
    const url = new URL(window.location.href);
    url.searchParams.set('artistId', artistId);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [artistId]);

  useEffect(() => {
    if (!organizationId || !artistId) {
      setServices([]);
      return;
    }
    let current = true;
    setLoadingServices(true);
    setError('');
    fetch(`/api/services?organizationId=${encodeURIComponent(organizationId)}&artistId=${encodeURIComponent(artistId)}&includeInactive=true`, { cache: 'no-store' })
      .then(responseData)
      .then(data => { if (current) setServices(data.services as Service[]); })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Unable to load services.'); })
      .finally(() => { if (current) setLoadingServices(false); });
    return () => { current = false; };
  }, [organizationId, artistId, importRevision]);

  function closeEditor() {
    setEditorOpen(false);
    setEditingId(null);
    setDraft({ ...blankDraft });
    setError('');
  }

  function startNew() {
    setEditingId(null);
    setEditorOpen(true);
    setDraft({ ...blankDraft });
    setError('');
    setNotice('');
  }

  function edit(service: Service) {
    setEditingId(service.id);
    setEditorOpen(true);
    setDraft(toDraft(service));
    setError('');
    setNotice('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!organizationId || !artistId || saving) return;
    const priceValue = draft.pricingType === 'FLAT' ? draft.basePrice : draft.pricingType === 'HOURLY' ? draft.hourlyRate : '';
    const priceCents = dollarsToCents(priceValue);
    if (priceCents === undefined) {
      setError('Enter a valid dollar amount with no more than two decimal places.');
      return;
    }
    const depositCents = draft.depositType === 'FIXED' ? dollarsToCents(draft.depositAmount) : null;
    if (draft.depositType === 'FIXED' && (depositCents === undefined || depositCents === null || depositCents <= 0)) {
      setError('Enter a positive fixed deposit amount.');
      return;
    }
    const depositPercent = draft.depositType === 'PERCENT' ? Number(draft.depositPercent) : null;
    if (draft.depositType === 'PERCENT' && (!Number.isInteger(depositPercent) || depositPercent! < 1 || depositPercent! > 100)) {
      setError('Enter a deposit percentage from 1 to 100.');
      return;
    }
    const body = {
      organizationId,
      ...(editingId ? {} : { artistId }),
      serviceType: draft.serviceType.trim().toUpperCase(),
      category: draft.category.trim() || null,
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      durationMinutes: Number(draft.durationMinutes),
      pricingType: draft.pricingType,
      basePriceCents: draft.pricingType === 'FLAT' ? priceCents : null,
      hourlyRateCents: draft.pricingType === 'HOURLY' ? priceCents : null,
      startingAt: draft.startingAt,
      depositType: draft.depositType,
      depositAmountCents: draft.depositType === 'FIXED' ? depositCents : null,
      depositPercent: draft.depositType === 'PERCENT' ? depositPercent : null,
      paymentProvider: draft.paymentProvider,
      requiresConsultation: draft.requiresConsultation,
      requiresArtistApproval: draft.requiresArtistApproval,
      active: draft.active,
      sortOrder: Number(draft.sortOrder),
    };

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(editingId ? `/api/services/${editingId}` : '/api/services', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await responseData(response);
      const updated = data.service as Service;
      setServices(current => {
        const next = editingId ? current.map(service => service.id === updated.id ? updated : service) : [...current, updated];
        return next.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      });
      setEditorOpen(false);
      setEditingId(null);
      setDraft({ ...blankDraft });
      setNotice(editingId ? 'Service updated.' : 'Service created.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save service.');
    } finally {
      setSaving(false);
    }
  }

  if (!user || !['OWNER','ARTIST'].includes(user.role)) return null;
  const groups = new Map<string, Service[]>();
  for (const service of services.filter(service => `${service.name} ${service.category || ""} ${service.serviceType}`.toLowerCase().includes(search.trim().toLowerCase()))) {
    const key = `${service.serviceType}\u0000${service.category || ''}`;
    groups.set(key, [...(groups.get(key) || []), service]);
  }

  return <Container className="catalog-settings" style={{ maxWidth: 1060, margin: '0 auto', padding: '36px 20px 80px', color: '#181716' }}>
    <a href={`/items?artistId=${artistId}`}>← Items & services</a>
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap', margin: '14px 0 22px' }}>
      <div><h1 style={{ margin: 0 }}>Services &amp; Pricing</h1><p style={{ color: '#706b66', margin: '7px 0 0' }}>Manage the active services and pricing Maia can share with clients.</p></div>
      <button type="button" onClick={startNew} disabled={!artistId || loadingArtists} style={primaryButton}>+ Add service</button>
    </header>

    {artistId && !loadingArtists && !loadingServices && services.length === 0 && <ServiceImport key={artistId} organizationId={organizationId} artistId={artistId} artistName={artists.find(artist=>artist.id===artistId)?.displayName || ''} onManual={startNew} onImported={() => setImportRevision(value => value + 1)} />}
    {services.length > 0 && <label style={{...labelStyle,marginBottom:20}}>Search services<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search services" style={field}/></label>}

    {error && !editorOpen && <p role="alert" style={alert}>{error}</p>}
    {notice && <p role="status" style={noticeStyle}>{notice}</p>}

    {editorOpen && <ReplyModal title={editingId ? 'Edit service' : 'New service'} busy={saving} error={error} className="catalog-editor-modal" onClose={closeEditor}><form onSubmit={save}>
      <div style={formGrid}>
        <label style={labelStyle}>Service category
          <input list="service-type-suggestions" required maxLength={40} value={draft.serviceType} onChange={event => setDraft({ ...draft, serviceType: event.target.value })} placeholder="e.g. TATTOO, HAIR, LASER" style={field} />
          <datalist id="service-type-suggestions">{['TATTOO', 'PIERCING', 'HAIR', 'BARBER', 'MASSAGE', 'NAILS', 'LASER', 'LASHES', 'BROWS', 'ESTHETICS'].map(type => <option key={type} value={type} />)}</datalist>
        </label>
        <label style={labelStyle}>Service name
          <input autoFocus required maxLength={120} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} style={field} />
        </label>
        <label style={labelStyle}>Duration (minutes)
          <input required={draft.pricingType !== 'QUOTE' || !draft.requiresArtistApproval} placeholder="Pending artist approval" type="number" min={1} max={1440} step={1} value={draft.durationMinutes} onChange={event => setDraft({ ...draft, durationMinutes: event.target.value })} style={field} />
          {draft.pricingType === 'QUOTE' && draft.requiresArtistApproval && <span style={{ fontSize: 12 }}>Leave blank when the artist must determine the duration. This service will accept inquiries; automatic scheduling and deposits are blocked.</span>}
        </label>
        <label style={labelStyle}>Pricing type
          <select value={draft.pricingType} onChange={event => setDraft({ ...draft, pricingType: event.target.value as PricingType })} style={field}>
            <option value="FLAT">Flat price</option><option value="HOURLY">Hourly</option><option value="QUOTE">Quote</option>
          </select>
        </label>
        <label style={labelStyle}>Deposit
          <select value={draft.depositType} onChange={event => setDraft({ ...draft, depositType: event.target.value as DepositType })} style={field}>
            <option value="NONE">No deposit</option><option value="FIXED">Fixed amount</option><option value="PERCENT">Percentage of service price</option>
          </select>
        </label>
        {draft.depositType !== 'NONE' && <label style={labelStyle}>Deposit payment provider
          <select value={draft.paymentProvider} onChange={event => setDraft({ ...draft, paymentProvider: event.target.value as PaymentProvider })} style={field}>
            <option value="SQUARE">Square</option><option value="STRIPE">Maia Payments</option><option value="VENMO_MANUAL">Venmo (manual confirmation)</option>
          </select>
        </label>}
        {draft.depositType !== 'NONE' && draft.paymentProvider === 'STRIPE' && <p style={{ color: '#706b66', fontSize: 13 }}>Maia Payments is powered by Stripe. Sandbox testing only; live card payments are not available yet.</p>}
        {draft.depositType === 'FIXED' && <label style={labelStyle}>Deposit amount (USD)
          <input type="number" min="0.01" step="0.01" inputMode="decimal" value={draft.depositAmount} onChange={event => setDraft({ ...draft, depositAmount: event.target.value })} style={field} />
        </label>}
        {draft.depositType === 'PERCENT' && <label style={labelStyle}>Deposit percentage
          <input type="number" min="1" max="100" step="1" value={draft.depositPercent} onChange={event => setDraft({ ...draft, depositPercent: event.target.value })} style={field} />
        </label>}
        {draft.pricingType === 'FLAT' && <label style={labelStyle}>Base price (USD)
          <input type="number" min="0" step="0.01" inputMode="decimal" value={draft.basePrice} onChange={event => setDraft({ ...draft, basePrice: event.target.value })} placeholder="60.00" style={field} />
        </label>}
        {draft.pricingType === 'HOURLY' && <label style={labelStyle}>Hourly rate (USD)
          <input type="number" min="0" step="0.01" inputMode="decimal" value={draft.hourlyRate} onChange={event => setDraft({ ...draft, hourlyRate: event.target.value })} placeholder="100.00" style={field} />
        </label>}
        <label style={{ ...labelStyle, gridColumn: '1 / -1' }}>Description
          <textarea maxLength={500} rows={3} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} style={field} />
        </label>
      </div>
      <details className="service-editor-subgroup">
        <summary>Optional subgroup{draft.category.trim() ? ` · ${draft.category.trim()}` : ''}</summary>
        <p>Use a subgroup only when you want to organize services within a category, such as Hair → Haircuts.</p>
        <label style={labelStyle}>Subgroup name
          <input maxLength={80} value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value })} placeholder="e.g. Haircuts" style={field} />
        </label>
      </details>
      <div className="service-editor-options" role="group" aria-label="Service options">
        {draft.pricingType !== 'QUOTE' && <label><input type="checkbox" checked={draft.startingAt} onChange={event => setDraft({ ...draft, startingAt: event.target.checked })} /> Starting at</label>}
        <label><input type="checkbox" checked={draft.requiresConsultation} onChange={event => setDraft({ ...draft, requiresConsultation: event.target.checked })} /> Requires consultation</label>
        <label><input type="checkbox" checked={draft.requiresArtistApproval} onChange={event => setDraft({ ...draft, requiresArtistApproval: event.target.checked })} /> Requires provider approval</label>
      </div>
      <div className="service-editor-settings">
        <div className="service-editor-status">
          <button type="button" disabled={saving} aria-label={draft.active ? "Deactivate service" : "Activate service"} title={draft.active ? "Deactivate service (save changes to apply)" : "Activate service (save changes to apply)"} onClick={() => setDraft({ ...draft, active: !draft.active })} style={catalogIconButton}><UiIcon name={draft.active ? "eye-off" : "eye"}/></button>
          <div><strong>{draft.active ? "Active" : "Inactive"}</strong><small>{editingId ? "Save changes to apply" : "Applies when you create this service"}</small></div>
        </div>
        <label style={labelStyle}>Sort order
          <input type="number" step={1} value={draft.sortOrder} onChange={event => setDraft({ ...draft, sortOrder: event.target.value })} style={field} />
        </label>
      </div>
      <div className="service-editor-actions">
        <button type="submit" disabled={saving} style={primaryButton}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create service'}</button>
        <button type="button" disabled={saving} onClick={closeEditor} style={secondaryButton}>Cancel</button>
      </div>
    </form></ReplyModal>}

    <section style={{ marginTop: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><h2 style={{ margin: 0, fontSize: 18 }}>Configured services</h2><span style={{ color: '#706b66', fontSize: 13 }}>{services.filter(service => service.active).length} active · {services.length} total</span></div>
      {loadingServices ? <p>Loading services…</p> : !artistId ? <section style={panel}>No artist profile is linked to your account.</section> : services.length === 0 ? <section style={panel}>No services are configured for this provider yet.</section> : groups.size === 0 ? <section style={panel}>No services match your search.</section> : [...groups.entries()].map(([key, group]) => {
        const [type, category] = key.split('\u0000');
        return <section key={key} style={{ ...panel, marginBottom: 12 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>{type}{category ? ` · ${category}` : ''}</h3>
          <div style={{ display: 'grid', gap: 8 }}>
            {group.map(service => <article key={service.id} style={serviceRow}>
              <div style={{ minWidth: 0 }}>
<span style={{ ...statusLabel, background: service.active ? '#e6f2ea' : '#eee', color: service.active ? '#2f7651' : '#68635e' }}>{service.active ? 'Active' : 'Inactive'}</span>
                <strong style={{display:"block",marginTop:6,overflowWrap:"anywhere"}}>{service.name}</strong><div style={{ color: '#706b66', fontSize: 13, marginTop: 4 }}>{service.durationMinutes === 0 ? 'Duration pending approval' : `${service.durationMinutes} min`} · {service.pricingType} · {formatPrice(service)}{service.depositType !== 'NONE' ? ` · ${service.paymentProvider === 'VENMO_MANUAL' ? 'Venmo manual' : service.paymentProvider}` : ''}{service.requiresConsultation ? ' · Consultation required' : ''}{service.requiresArtistApproval ? ' · Approval required' : ''}</div>
                {service.description && <p style={{ margin: '5px 0 0', color: '#706b66', fontSize: 13 }}>{service.description}</p>}
              </div>
              <button type="button" aria-label={`Edit ${service.name}`} title="Edit service" disabled={saving} onClick={() => edit(service)} style={catalogIconButton}><UiIcon name="edit"/></button>
            </article>)}
          </div>
        </section>;
      })}
    </section>
  </Container>;
}
