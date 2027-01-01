"use client";
import {appointmentDateLabel} from '@/packages/inbox/booking-reply';
import { preparedEstimateReply, stripInternalReplyLabel } from '@/packages/ai/src/reply-format';

import { liveSmsNumber, type SmsNumberRecord } from '@/packages/onboarding/sms-number';
import { CSSProperties, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {usePlanFeatures} from '@/components/plan-features';
import { useSession } from "@/components/session-gate";
import "./inbox.css";
import { artistColor } from '@/packages/studio/artist-colors';
import ReplyModal from '@/components/reply-modal';
import UiIcon from "@/components/ui-icon";

type InboxItem = {
  id: string;
  artistId: string;
  artistName: string;
  artistColor: string | null;
  artistAiMode: string;
  clientId: string;
  clientName: string;
  clientPhone: string | null;
  channel: string;
  status: string;
  aiEnabled: boolean;
  aiReplyMode: string | null;
  replyMode: string;
  unreadCount: number;
  mode: "AI" | "HUMAN" | "CLOSED";
  lastMessageAt: string | null;
  latestMessage: { id: string; senderType: string; content: string; createdAt: string } | null;
};

type Detail = {
  timezone: string;
  booking?: {id:string;startsAt:string;status:string;depositStatus:string;depositCents:number|null}|null;
  bookingSuggestion?: { localStart: string; sourceMessageId: string; evidenceMessageId: string } | null;
  estimateProgress: { status: string };
  schedulingProvider: string;
  smsReplyBlockReason: string | null;
  websiteRequest?: {id:string;draftStatus:string|null}|null;
  quote?: { revisionId?: string; action: string; serviceId: string; priceCents: number; durationMinutes: number; bookingId?: string; startsAt?: string };
  invoiceServices: Array<{id:string;name:string}>;
  quoteServices: Array<{ id: string; name: string; durationMinutes: number; basePriceCents: number | null }>;
  sharedSmsArtists?: Array<{id:string;name:string}>;
  conversation: InboxItem & { humanTakeoverAt: string | null; externalParticipantId: string | null };
  artist: { id: string; displayName: string; calendarColor: string | null; aiMode: string; requiresSupervisorApproval: boolean };
  draft?: { id: string; body: string } | null;
  client: { id: string; name: string; phone: string | null; email: string | null; smsOptIn: boolean };
  messages: Array<{ id: string; senderType: string; content: string; createdAt: string; metadata: { provider?: string; attachments?: Array<{ type: string; url?: string }> } | null }>;
  events: Array<{ id: string; action: string; fromMode: string | null; toMode: string | null; createdAt: string; userName: string | null; details?: unknown }>;
};

const conversationFilters = [
  { value: "all", label: "All" },
  { value: "SMS", label: "SMS" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "needs-reply", label: "Needs reply" },
] as const;

type Filter = (typeof conversationFilters)[number]["value"];
type SetupShortcuts = { sms: boolean; social: boolean; smsNumber: string | null };
type SmsSetupStatus = {
  defaultArtistId: string | null;
  artists: Array<{
    artist: { id: string };
    account: unknown | null;
    messagingService: unknown | null;
    phoneNumber: SmsNumberRecord;
  }>;
};
type DismissedSetupShortcuts = { sms: boolean; social: boolean; smsNumber: boolean };

async function json<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

function time(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const elapsed = Date.now() - date.getTime();
  if (elapsed < 60_000) return "now";
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m`;
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)}h`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?";
}

export default function InboxPage() {
  const session = useSession();
  const features=usePlanFeatures();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [mobileConversationOpen, setMobileConversationOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const requestedConversationHandled = useRef(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const inboxSearchKey = `maia:assistant-return-search:${session?.organization_id ?? ''}`;
  useEffect(() => {
    if (!session?.organization_id) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('restore') !== 'assistant') return;
    const savedFilter = conversationFilters.find(option => option.value === params.get('filter'));
    if (savedFilter) setFilter(savedFilter.value);
    try { setSearch(window.sessionStorage.getItem(inboxSearchKey) ?? ''); } catch {}
  }, [inboxSearchKey, session?.organization_id]);
  const [draft, setDraft] = useState("");
  const [inlineDraft, setInlineDraft] = useState<{ id: string; body: string } | null>(null);
  useEffect(() => {
    if (detail?.conversation.id !== selectedId) return;
    const next = detail?.draft;
    setInlineDraft(current => next ? current?.id === next.id ? current : { ...next } : null);
  }, [selectedId, detail?.conversation.id, detail?.draft?.id]);
  const [draftAction, setDraftAction] = useState<'generate' | 'discard' | null>(null);
  const [draftNotice, setDraftNotice] = useState('');
  const [estimateRevisionId, setEstimateRevisionId] = useState<string | null>(null);
  const [manualComposerOpen, setManualComposerOpen] = useState(false);
  const [estimateEditorOpen, setEstimateEditorOpen] = useState(false);
  const [bookingEditorOpen, setBookingEditorOpen] = useState(false);
  const [bookingStart, setBookingStart] = useState('');
  const [bookingAutomations, setBookingAutomations] = useState(true);
  useEffect(() => { setManualComposerOpen(false); setInlineDraft(null); setEstimateEditorOpen(false); }, [selectedId]);
  const [quoteService, setQuoteService] = useState("");
  const [datesOpen,setDatesOpen]=useState(false);
  const [invoiceOpen,setInvoiceOpen]=useState(false),[invoiceService,setInvoiceService]=useState('');
  const [invoicePreview,setInvoicePreview]=useState<{serviceName:string;amountCents:number;depositRequired:boolean;fingerprint:string}|null>(null);
  useEffect(()=>{setInvoiceOpen(false);setInvoicePreview(null);setInvoiceService('');setEstimateEditorOpen(false);setDatesOpen(false);},[selectedId]);
  async function prepareConversationInvoice(prepare=false){
    if(!selectedId||!invoiceService||working)return;
    setWorking(true);setError(null);
    try{
      const result=await json<{serviceName:string;amountCents:number;depositRequired:boolean;fingerprint:string;reply?:string}>(await fetch(`/api/inbox/${selectedId}/invoice`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:prepare?'PREPARE':'PREVIEW',serviceId:invoiceService,...(prepare?{fingerprint:invoicePreview?.fingerprint}:{})})}));
      if(prepare&&result.reply){setDraft(result.reply);setEstimateRevisionId(null);setManualComposerOpen(true);setInvoiceOpen(false);setInvoicePreview(null);setDraftNotice('Square payment link prepared. Review the unsent reply. Nothing charged or sent.');window.requestAnimationFrame(()=>manualReplyRef.current?.focus());}
      else setInvoicePreview(result);
    }catch(cause){setError(cause instanceof Error?cause.message:'Could not prepare invoice. Nothing was sent.');setInvoicePreview(null);}
    finally{setWorking(false);}
  }
  const manualReplyRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      document.querySelectorAll<HTMLDetailsElement>('.conversation-options[open], .reply-composer-options[open]').forEach(menu => {
        if (event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
      });
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      document.querySelectorAll<HTMLDetailsElement>('.conversation-options[open], .reply-composer-options[open]').forEach(menu => {
        menu.open = false; menu.querySelector('summary')?.focus();
      });
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, []);

  const [quotePrice, setQuotePrice] = useState("");
  const [quoteDuration, setQuoteDuration] = useState("");
  const [squareBookingId, setSquareBookingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schedulingNotice, setSchedulingNotice] = useState<string | null>(null);
  const [setupShortcuts, setSetupShortcuts] = useState<SetupShortcuts | null>(null);
  const [dismissedSetupShortcuts, setDismissedSetupShortcuts] = useState<DismissedSetupShortcuts>({ sms: false, social: false, smsNumber: false });
  const messageStreamRef = useRef<HTMLDivElement | null>(null);

  const loadList = useCallback(async () => {
    try {
      const data = await json<{ conversations: InboxItem[] }>(await fetch("/api/inbox", { cache: "no-store" }));
      setItems(data.conversations);
      const requested = !requestedConversationHandled.current ? data.conversations.find(item=>item.id===new URLSearchParams(window.location.search).get('conversationId')) : undefined;
      if (requested) { requestedConversationHandled.current=true; setSelectedId(requested.id); setMobileConversationOpen(true); }
      else setSelectedId(current => current ?? (window.matchMedia("(max-width: 900px)").matches ? null : data.conversations[0]?.id ?? null));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load inbox");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string, markRead = true) => {
    try {
      const data = await json<Detail>(await fetch(`/api/inbox/${id}`, { cache: "no-store" }));
      setDetail(data);
      if (markRead && data.conversation.unreadCount > 0) {
        await json(await fetch(`/api/inbox/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "MARK_READ" }) }));
        setDetail(current => current ? { ...current, conversation: { ...current.conversation, unreadCount: 0 } } : current);
        await loadList();
      }
      return data;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load conversation");
    }
  }, [loadList]);

  useEffect(() => { void loadList(); const timer = window.setInterval(loadList, 15_000); return () => window.clearInterval(timer); }, [loadList]);
  useEffect(() => {
    const organizationId = session?.organization_id ?? "";
    const userId = session?.id ?? "";
    if (!organizationId || !userId) return;
    const dismissedKey = (channel: keyof DismissedSetupShortcuts) => `maia:inbox-setup-shortcut-dismissed:${channel}:${organizationId}:${userId}`;
    try {
      setDismissedSetupShortcuts({
        sms: window.localStorage.getItem(dismissedKey("sms")) === "true",
        social: window.localStorage.getItem(dismissedKey("social")) === "true",
        smsNumber: window.localStorage.getItem(dismissedKey("smsNumber")) === "true",
      });
    } catch { setDismissedSetupShortcuts({ sms: false, social: false, smsNumber: false }); }
    let active = true;
    async function loadSetupStatus() {
      try {
        const [sms, social] = await Promise.allSettled([
          fetch(`/api/twilio/status?organizationId=${encodeURIComponent(organizationId)}`, { cache: "no-store" }).then(json<SmsSetupStatus>),
          fetch("/api/channels", { cache: "no-store" }).then(json<{ connections: Array<unknown> }>),
        ]);
        const ownSetup = sms.status === "fulfilled"
          ? sms.value.artists.find(({ artist }) => artist.id === sms.value.defaultArtistId)
          : undefined;
        const smsNumber = liveSmsNumber(ownSetup?.phoneNumber);
        const relevantSetups = ownSetup ? [ownSetup] : sms.status === "fulfilled" ? sms.value.artists : [];
        if (active) setSetupShortcuts({
          smsNumber,
          sms: !smsNumber && relevantSetups.some(artist => !artist.account && !artist.messagingService && !artist.phoneNumber),
          social: social.status === "fulfilled" && social.value.connections.length === 0,
        });
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to check messaging setup");
      }
    }
    void loadSetupStatus();
    return () => { active = false; };
  }, [session?.organization_id, session?.id]);
  function dismissSetupShortcut(channel: keyof DismissedSetupShortcuts) {
    if (!session?.organization_id || !session.id) return;
    try { window.localStorage.setItem(`maia:inbox-setup-shortcut-dismissed:${channel}:${session.organization_id}:${session.id}`, "true"); } catch { /* Dismiss for this visit when storage is unavailable. */ }
    setDismissedSetupShortcuts(current => ({ ...current, [channel]: true }));
  }
  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    void loadDetail(selectedId);
    const timer = window.setInterval(() => { void loadDetail(selectedId, false); }, 5_000);
    return () => window.clearInterval(timer);
  }, [selectedId, loadDetail]);
  const messageCount = detail?.messages.length ?? 0;
  useEffect(() => {
    const stream = messageStreamRef.current;
    if (!stream) return;
    const frame = window.requestAnimationFrame(() => stream.scrollTo({ top: stream.scrollHeight, behavior: "smooth" }));
    return () => window.cancelAnimationFrame(frame);
  }, [selectedId, messageCount]);

  const visible = useMemo(() => items.filter(item => {
    if (filter === "needs-reply") {
      if (item.mode === "CLOSED" || item.latestMessage?.senderType !== "CLIENT") return false;
    } else if (filter !== "all" && item.channel !== filter) {
      return false;
    }
    const haystack = `${item.clientName} ${item.clientPhone ?? ""} ${item.artistName}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }), [items, filter, search]);

  async function action(actionName: "TAKE_OVER" | "RETURN_TO_AI" | "CLOSE" | "REOPEN") {
    if (!selectedId) return;
    setWorking(true);
    try {
      await json(await fetch(`/api/inbox/${selectedId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: actionName }) }));
      await Promise.all([loadDetail(selectedId, false), loadList()]);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update conversation");
    } finally {
      setWorking(false);
    }
  }

  useEffect(() => { setQuoteService(""); setQuotePrice(""); setQuoteDuration(""); setSquareBookingId(""); setSchedulingNotice(null); setError(null); setDraftNotice(''); setInlineDraft(null); }, [selectedId]);

  async function changeReplyMode(aiMode: "DRAFT" | "ASSISTED" | "DEFAULT") {
    if (!selectedId || working) return;
    setWorking(true);
    try {
      await json(await fetch(`/api/inbox/${selectedId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'SET_REPLY_MODE', aiMode, enableAi: true }) }));
      setDraft(''); setInlineDraft(null);
      await Promise.all([loadDetail(selectedId, false), loadList()]); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to change reply mode'); }
    finally { setWorking(false); }
  }

  async function manageDraft(discard = false) {
    if (!selectedId || working) return;
    setWorking(true); setDraftAction(discard ? 'discard' : 'generate'); setDraftNotice(discard?'':'Preparing a reply draft… Controls will return when it finishes. Nothing is sent.');
    try {
      await json(await fetch(`/api/inbox/${selectedId}/draft${discard ? `?draftId=${encodeURIComponent(detail?.draft?.id || '')}` : ''}`, { method: discard ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' }, body: discard ? undefined : '{}', signal: AbortSignal.timeout(60_000) }));
      setInlineDraft(null);
      if (!discard) setManualComposerOpen(false);
      setDraftNotice(discard ? 'Draft discarded.' : 'New draft ready for review.');
      await loadDetail(selectedId, false); setError(null);
    } catch (cause) { setDraftNotice('');setError(cause instanceof DOMException&&cause.name==='TimeoutError'?'Draft generation is taking too long. Refresh to check for a prepared draft, or try again. Nothing was sent.':cause instanceof Error ? cause.message : 'Unable to prepare draft'); }
    finally { setWorking(false); setDraftAction(null); }
  }

  useEffect(() => { setBookingEditorOpen(false); setBookingStart('');  setBookingAutomations(true); }, [selectedId, detail?.messages.at(-1)?.id, detail?.quote?.revisionId]);

  async function approveBooking(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !detail?.quote?.revisionId || working) return;
    const savedApproval = detail.booking ? detail.events.find(event => event.action === 'QUOTE_ACCEPTED' && (event.details as {appointmentId?:string})?.appointmentId === detail.booking?.id)?.details as {approvalSourceMessageId?:string; suppressAutomatedMessages?:boolean} | undefined : undefined;
    const source = detail.messages.find(message => message.id === savedApproval?.approvalSourceMessageId) || detail.messages.filter(message => message.senderType === 'CLIENT').at(-1);
    if (!source) return;
    const savedLocal = detail.booking ? new Intl.DateTimeFormat('sv-SE',{timeZone:detail.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(detail.booking.startsAt)).replace(' ','T') : undefined;
    setWorking(true);
    try {
      const data = await json<{ warning?: string; scheduled?: string[]; automationsSuppressed?: boolean }>(await fetch(`/api/inbox/${selectedId}/booking`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revisionId: detail.quote.revisionId, sourceMessageId: source.id, localStart: savedLocal || bookingStart || detail.bookingSuggestion?.localStart, clientAccepted: true, scheduleAutomations: savedApproval ? !savedApproval.suppressAutomatedMessages : bookingAutomations }) }));
      setInlineDraft(null); setManualComposerOpen(false); setBookingEditorOpen(false); setDatesOpen(false);
      setSchedulingNotice(data.warning || (data.automationsSuppressed ? 'Booking saved and reply prepared. No consent or reminder messages scheduled.' : `Booking saved and reply prepared. Nothing sent.${data.scheduled?.includes('APPOINTMENT_WAIVER_SEND') ? ' Consent form scheduled under your automation settings.' : ' Consent follows your automation settings after confirmation.'}`));
      await Promise.all([loadDetail(selectedId, false), loadList()]); setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to approve booking');
      await loadDetail(selectedId, false);
    } finally { setWorking(false); }
  }

  async function quoteScheduling(action: 'AI_SCHEDULE' | 'MANUAL_SCHEDULE') {
    if (!selectedId || working) return;
    setWorking(true);
    try {
      await json(await fetch(`/api/inbox/${selectedId}/quote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }));
      await Promise.all([loadDetail(selectedId, false), loadList()]); setError(null);
      if (action === 'AI_SCHEDULE') {setManualComposerOpen(false);setDatesOpen(false);}
      setSchedulingNotice(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to change scheduling mode'); }
    finally { setWorking(false); }
  }

  useEffect(() => { setEstimateRevisionId(null); setBookingEditorOpen(false); setBookingStart('');  }, [selectedId]);

  function chooseQuoteService(id: string) {
    const service = detail?.quoteServices.find(item => item.id === id);
    setQuoteService(id);
    const saved = detail?.quote?.serviceId === id ? detail.quote : null;
    setQuotePrice(saved ? String(saved.priceCents / 100) : service?.basePriceCents == null ? "" : String(service.basePriceCents / 100));
    setQuoteDuration(saved ? String(saved.durationMinutes) : service?.durationMinutes ? String(service.durationMinutes) : "");
  }

  function prepareEstimateReply() {
    if (!detail?.quote || !['QUOTE_APPROVED', 'QUOTE_AI_SCHEDULING'].includes(detail.quote.action)) return;
    setEstimateRevisionId(detail.quote.revisionId || null);
    const service = detail.quoteServices.find(item => item.id === detail.quote!.serviceId);
    setDraft(preparedEstimateReply(service?.name || '', detail.quote.priceCents, detail.quote.durationMinutes));
    setManualComposerOpen(true);
    window.requestAnimationFrame(() => { manualReplyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); manualReplyRef.current?.focus({ preventScroll: true }); });
  }

  async function saveQuote(event: FormEvent, link = false) {
    event.preventDefault();
    if (!selectedId) return;
    setWorking(true);
    try {
      await json(await fetch(`/api/inbox/${selectedId}/quote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(link ? { action: "LINK_BOOKING", bookingId: squareBookingId.trim() } : { action: "APPROVE", serviceId: quoteService || detail?.quoteServices[0]?.id, priceCents: Math.round(Number(quotePrice) * 100), durationMinutes: Number(quoteDuration) }) }));
      const [saved] = await Promise.all([loadDetail(selectedId, false), loadList()]);
      if (!link && saved?.quote) {
        const service = saved.quoteServices.find(item => item.id === saved.quote!.serviceId);
        setEstimateRevisionId(saved.quote.revisionId || null);
        setDraft(preparedEstimateReply(service?.name || '', saved.quote.priceCents, saved.quote.durationMinutes));
        setManualComposerOpen(true);
        setDraftNotice('Estimate saved and drafted. Review before sending.');
        window.requestAnimationFrame(() => { manualReplyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); manualReplyRef.current?.focus({ preventScroll: true }); });
      }
      setError(null); setEstimateEditorOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save quote"); }
    finally { setWorking(false); }
  }

  const requiresReview = Boolean(detail?.artist.requiresSupervisorApproval && session?.role !== 'OWNER');
  async function submitForReview() {
    if (!selectedId || working || !inlineDraft || inlineDraft.id !== detail?.draft?.id) return;
    setWorking(true);
    try {
      await json(await fetch(`/api/inbox/${selectedId}/draft`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: inlineDraft.body, draftId: inlineDraft.id }) }));
      await loadDetail(selectedId, false); setDraftNotice('Saved for owner review. Nothing sent to the client.'); setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save draft'); }
    finally { setWorking(false); }
  }
  async function sendReply(body: string, draftId?: string) {
    if (!selectedId || working || !body.trim()) return;
    if (draftId && draftId !== detail?.draft?.id) return;
    setWorking(true);
    try {
      await json(await fetch(`/api/inbox/${selectedId}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: body.trim(), ...(draftId ? { draftId } : {}), ...(!draftId && estimateRevisionId ? { estimateRevisionId } : {}) }) }));
      setDraft("");
      setEstimateRevisionId(null);
      setInlineDraft(null);
      setManualComposerOpen(false);
      await Promise.all([loadDetail(selectedId, false), loadList()]);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send message");
    } finally {
      setWorking(false);
    }
  }

  const reviewingDraft = Boolean(detail?.conversation.replyMode === 'DRAFT' && detail.draft && !manualComposerOpen);
  const replyBody = reviewingDraft ? inlineDraft?.id === detail?.draft?.id ? inlineDraft!.body : detail?.draft?.body || '' : draft;
  useEffect(() => {
    const editor = manualReplyRef.current;
    if (!editor) return;
    const resize = () => {
      editor.style.height = 'auto';
      const { minHeight, maxHeight } = window.getComputedStyle(editor);
      editor.style.height = `${Math.min(Math.max(editor.scrollHeight + 2, parseFloat(minHeight)), parseFloat(maxHeight))}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [replyBody, selectedId, reviewingDraft]);
  const hasUnbookedEstimate = Boolean(detail?.quote && ['QUOTE_APPROVED', 'QUOTE_AI_SCHEDULING'].includes(detail.quote.action));
  const estimateLabel = detail?.booking?.status==='CONFIRMED' ? 'Confirmed' : detail?.booking?.status==='PAYMENT_PENDING' ? 'Awaiting deposit' : !hasUnbookedEstimate ? 'Appointment linked' : detail?.estimateProgress.status === 'ACCEPTED' ? 'Accepted' : detail?.estimateProgress.status === 'AWAITING_ACCEPTANCE' ? 'Awaiting acceptance' : 'Not sent';
  const datesBlockReason = requiresReview ? 'A studio owner must review scheduling.' : detail?.conversation.replyMode !== 'DRAFT' ? 'Select draft mode to prepare dates.' : !hasUnbookedEstimate ? detail?.booking ? 'This request already has an appointment.' : 'Save and send an estimate first.' : detail?.estimateProgress.status !== 'ACCEPTED' ? 'The client must accept the sent estimate before dates can be offered.' : null;
  function openDatesModal(){setEstimateEditorOpen(false);setInvoiceOpen(false);setError(null);setDatesOpen(true);}
  function openEstimateEditor() {
    setInvoiceOpen(false);setDatesOpen(false);setError(null);
    chooseQuoteService(detail?.quote?.serviceId || detail?.quoteServices[0]?.id || '');
    setEstimateEditorOpen(current => !current);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (detail?.conversation.channel === 'WEBSITE') return;
    if (requiresReview) { if (reviewingDraft) await submitForReview(); return; }
    await sendReply(replyBody, reviewingDraft ? detail?.draft?.id : undefined);
  }

  return <main className={`inbox-page ${mobileConversationOpen ? "conversation-open" : ""}`}>
    <header className="inbox-topbar">
      <div>
        <h1>Conversations</h1>
        <p>One inbox for website requests, SMS, Instagram, and Facebook conversations.</p>
      </div>
      {session?.role === 'OWNER' && (
        <a href={`/settings/assistant?${new URLSearchParams({
          from: 'inbox',
          filter,
          ...(selectedId ? { conversationId: selectedId } : {}),
        })}`} className="inbox-assistant-settings" onClick={() => {
          try { window.sessionStorage.setItem(inboxSearchKey, search); } catch {}
        }}>
          <UiIcon name="settings" /> AI assistant settings
        </a>
      )}
    </header>

    {schedulingNotice && !error && <div className="inbox-alert inbox-toast" role="status">{schedulingNotice}<button aria-label="Dismiss notice" onClick={() => setSchedulingNotice(null)}>×</button></div>}
    {error && <div className={selectedId ? "inbox-alert inbox-toast" : "inbox-alert"} role="alert"><div>{error}{detail && (/^Map this tattoo service to Square/.test(error) || /^Map this service to a \d+-minute Square variation/.test(error)) && <a className="inbox-error-action" href={`/settings/scheduling?artistId=${encodeURIComponent(detail.artist.id)}#service-mappings`}>Update Square service mapping →</a>}</div><button aria-label="Dismiss error" onClick={() => setError(null)}>×</button></div>}
    {setupShortcuts?.smsNumber && !dismissedSetupShortcuts.smsNumber && <div className="inbox-setup-shortcut inbox-number-banner">
      <a href="/settings/sms?tab=phone"><strong>Your SMS number</strong><span>{setupShortcuts.smsNumber}</span></a>
      <button type="button" className="inbox-setup-dismiss" onClick={() => dismissSetupShortcut("smsNumber")} aria-label="Dismiss SMS number banner" title="Dismiss on this device">×</button>
    </div>}
    {setupShortcuts && ((setupShortcuts.sms && !dismissedSetupShortcuts.sms) || (setupShortcuts.social && !dismissedSetupShortcuts.social)) && <section className="inbox-setup-shortcuts" aria-label="Messaging setup shortcuts">
      {setupShortcuts.sms && !dismissedSetupShortcuts.sms && <div className="inbox-setup-shortcut">
        <a href="/settings/sms"><strong>Set up SMS</strong><span>Connect SMS to receive text conversations.</span></a>
        <button type="button" className="inbox-setup-dismiss" onClick={() => dismissSetupShortcut("sms")} aria-label="Dismiss SMS setup shortcut">×</button>
      </div>}
      {setupShortcuts.social && !dismissedSetupShortcuts.social && <div className="inbox-setup-shortcut">
        <a href="/channels"><strong>Set up social messaging</strong><span>Connect Instagram or Facebook to receive social conversations.</span></a>
        <button type="button" className="inbox-setup-dismiss" onClick={() => dismissSetupShortcut("social")} aria-label="Dismiss social messaging setup shortcut">×</button>
      </div>}
    </section>}

    <div className="inbox-grid">
      <section className="thread-panel" aria-label="Conversation list">
        <div className="thread-tools">
          <label className="search-box"><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search clients or artists" /></label>
          <div className="filter-row">
            {conversationFilters.map(({ value, label }) => (
              <button key={value} type="button" onClick={() => setFilter(value)}
                aria-pressed={filter === value} className={filter === value ? "selected" : ""}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="thread-list">
          {loading ? <div className="inbox-empty">Loading conversations…</div> : visible.length === 0 ? <div className="inbox-empty">No conversations match this view.</div> : visible.map(item =>
            <button key={item.id} className={`thread ${selectedId === item.id ? "active" : ""}`} onClick={() => { setDraft(""); setEstimateRevisionId(null); setSelectedId(item.id); setMobileConversationOpen(true); }}>
              <span className="thread-avatar">{initials(item.clientName)}</span>
              <span className="thread-copy">
                <span className="thread-line"><strong>{item.clientName}</strong><time>{time(item.lastMessageAt)}</time></span>
                <span className="thread-artist"><span className="artist-dot" style={{'--artist-color':artistColor(item.artistId,item.artistColor)} as CSSProperties}/> {item.channel === 'WEBSITE' ? 'Website request' : item.channel} · {item.artistName}</span>
                <span className="thread-preview">{item.latestMessage?.content ?? "No messages yet"}</span>
              </span>
              <span className="thread-flags"><span className={`mode-badge ${item.mode.toLowerCase()}`}>{item.status === "BOOKING_LINKED" ? "Booked" : item.status === "QUOTE_APPROVED" ? "Estimate approved" : item.status === "AWAITING_QUOTE" ? "Awaiting quote" : item.mode === "AI" ? !features?.aiReplies ? "Studio reply" : item.replyMode === 'DRAFT' ? 'Draft mode' : "AI active" : item.mode === "HUMAN" ? "Human" : "Closed"}</span>{item.unreadCount > 0 && <span className="unread-count">{item.unreadCount}</span>}</span>
            </button>)}
        </div>
      </section>

      <section className="chat-panel" aria-label="Selected conversation">
        <button className="conversation-back" onClick={() => { setMobileConversationOpen(false); setSelectedId(null); setDraft(""); setEstimateRevisionId(null); }}>← Conversations</button>
        {!detail || detail.conversation.id !== selectedId ? <div className="chat-placeholder"><div>◌</div><h2>{selectedId ? "Loading conversation…" : "Select a conversation"}</h2><p>Messages and takeover controls will appear here.</p></div> : <>
          <header className="chat-header">
            {detail.conversation.externalParticipantId === 'studio-sms-review' && detail.conversation.channel === 'SMS' && <div>
              <strong>Shared SMS needs an artist</strong>
              {Boolean(detail.sharedSmsArtists?.length) && <label> Assign to
                <select aria-label="Assign shared SMS to an artist" value="" disabled={working} onChange={async event=>{
                  const artistId=event.target.value;
                  if(!artistId||!selectedId)return;
                  setWorking(true);
                  try{
                    await json(await fetch(`/api/inbox/${selectedId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'ASSIGN_SHARED_SMS',artistId})}));
                    await Promise.all([loadDetail(selectedId,false),loadList()]);
                  }catch(error){setError(error instanceof Error?error.message:'Could not assign this conversation.');}
                  finally{setWorking(false);}
                }}>
                  <option value="">Choose an artist</option>
                  {detail.sharedSmsArtists?.map(artist=><option key={artist.id} value={artist.id}>{artist.name}</option>)}
                </select>
              </label>}
            </div>}
            <div className="chat-person" style={{borderLeft:`4px solid ${artistColor(detail.artist.id,detail.artist.calendarColor)}`,paddingLeft:12}}><span className="thread-avatar large">{initials(detail.client.name)}</span><div><h2>{detail.client.name}</h2><p>{detail.conversation.channel === "SMS" ? detail.client.phone ?? "No phone" : detail.conversation.channel === 'WEBSITE' ? 'Website request' : `${detail.conversation.channel} · ${detail.conversation.externalParticipantId ?? "Unknown sender"}`} · {detail.artist.displayName}</p></div></div>
            <div className="chat-actions">
              <span className={`mode-badge ${detail.conversation.mode.toLowerCase()}`}>{detail.conversation.status === "BOOKING_LINKED" ? "Booked" : detail.conversation.status === "QUOTE_APPROVED" ? "Estimate approved" : detail.conversation.status === "AWAITING_QUOTE" ? "Awaiting quote" : detail.conversation.mode === "AI" ? !features?.aiReplies ? "Studio reply" : detail.conversation.replyMode === 'DRAFT' ? 'AI drafting' : "AI responding" : detail.conversation.mode === "HUMAN" ? "AI off" : "Closed"}</span>
              <details className="conversation-options" onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}>
                <summary aria-label="Conversation reply mode and actions">Reply mode <span aria-hidden="true">⌄</span></summary>
                <div className="conversation-options-panel">
                  {features?.aiReplies && detail.conversation.mode !== 'CLOSED' ? (
                    <div className="quick-reply-modes" role="group" aria-label="Reply mode for this conversation">
                      {([
                        { mode: 'DRAFT', label: 'Draft' },
                        { mode: 'ASSISTED', label: 'Auto' },
                        { mode: 'OFF', label: 'Off' },
                      ] as const).map(({ mode, label }) => {
                        const current = !detail.conversation.aiEnabled ? 'OFF' : detail.conversation.replyMode === 'DRAFT' ? 'DRAFT' : 'ASSISTED';
                        const cannotEnable = detail.conversation.externalParticipantId === 'studio-sms-review';
                        const cannotAuto = detail.artist.requiresSupervisorApproval || detail.conversation.channel === 'WEBSITE';
                        return <button key={mode} type="button" aria-pressed={current === mode}
                          disabled={working || (mode !== 'OFF' && cannotEnable) || (mode === 'ASSISTED' && cannotAuto)}
                          onClick={() => {
                            if (current === mode) return;
                            if (mode === 'OFF') void action('TAKE_OVER');
                            else void changeReplyMode(mode);
                          }}>{label}</button>;
                      })}
                    </div>
                  ) : !features?.aiReplies && (
                    <p className="draft-mode-note">{features ? <>Draft and automatic replies require Maia AI. <a href="/settings/billing">View plans</a></> : 'Checking Maia AI availability…'}</p>
                  )}
                  {features?.aiReplies && detail.conversation.aiEnabled && detail.conversation.mode !== 'CLOSED' && detail.conversation.channel !== 'WEBSITE' && detail.conversation.externalParticipantId !== 'studio-sms-review' && detail.conversation.aiReplyMode && (
                    <button type="button" className="plain-btn" disabled={working} onClick={() => void changeReplyMode('DEFAULT')}>Use artist default</button>
                  )}
              {detail.quote?.action === "QUOTE_AI_SCHEDULING" && <button disabled={working} className="plain-btn" onClick={() => quoteScheduling("MANUAL_SCHEDULE")}>Book manually</button>}
                {features?.aiReplies && <p className="draft-mode-note">{detail.artist.requiresSupervisorApproval ? 'Owner approval required. Automatic replies are disabled.' : 'Applies only to this conversation.'} Artist default: {detail.artist.aiMode === 'DRAFT' ? 'Draft only · review before sending' : 'Send automatically'}.</p>}
              {detail.conversation.mode === "CLOSED" ? <button disabled={working} onClick={() => action("REOPEN")} className="plain-btn">Reopen</button> : <button disabled={working} onClick={() => action("CLOSE")} className="plain-btn">Close conversation</button>}
              </div></details>
            </div>
          </header>

          <div className="message-stream" ref={messageStreamRef}>
            {detail.websiteRequest&&<p className="reply-notice"><a href={`/requests/${detail.websiteRequest.id}`}>View submitted request & attachments</a></p>}
            {detail.conversation.status === "AWAITING_QUOTE" && <div className="composer-lock"><strong>Awaiting your estimate</strong><span>Requested {time(detail.conversation.humanTakeoverAt)}. Maia is paused. Review the request, reply with your estimate or questions, then enable AI scheduling when ready.</span><p>{(detail.events.find(event => event.action === "QUOTE_REQUESTED")?.details as { summary?: string } | undefined)?.summary}</p></div>}
            {detail.messages.length === 0 ? <div className="inbox-empty">No messages yet.</div> : detail.messages.map(message => {
              const client = message.senderType === "CLIENT";
              const system = message.senderType === "SYSTEM";
              return <div key={message.id} className={`message-row ${client ? "incoming" : system ? "system" : "outgoing"}`}>
                <div className="message-bubble"><p>{client ? message.content : stripInternalReplyLabel(message.content)}</p>{message.metadata?.attachments?.map((attachment, index) => attachment.url && attachment.type === "image" && attachment.url.startsWith("https://") ? <a key={index} href={message.metadata?.provider === "twilio" ? `/api/inbox/${detail.conversation.id}/media/${message.id}/${index}` : attachment.url} target="_blank" rel="noreferrer"><img src={message.metadata?.provider === "twilio" ? `/api/inbox/${detail.conversation.id}/media/${message.id}/${index}` : attachment.url} alt="Client reference image" loading="lazy" referrerPolicy="no-referrer" style={{ display: "block", maxWidth: "100%", maxHeight: 300, borderRadius: 8, marginTop: 8 }} /></a> : attachment.url ? <a key={index} href={attachment.url} target="_blank" rel="noreferrer">View {attachment.type} attachment</a> : <span key={index}>{attachment.type} attachment</span>)}<small>{client ? detail.client.name : system ? "System" : message.senderType === "AI" ? "AI receptionist" : session?.name ?? "Studio"} · {new Date(message.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></div>
              </div>;
            })}
          </div>

          <div className={`composer-area ${detail.conversation.replyMode === 'DRAFT' ? 'draft-composer' : ''}`}>
            <section className="reply-panel" aria-label="Reply panel">
              <header className="reply-panel-heading"><h3>Reply</h3><span>{!features?.aiReplies ? 'Studio reply' : detail.conversation.replyMode === 'DRAFT' ? (detail.conversation.channel === 'WEBSITE' ? 'Draft mode · Nothing sent' : 'Draft mode · Review before sending') : detail.conversation.mode === 'HUMAN' ? 'AI paused' : 'Studio reply'}</span></header>
              {detail.conversation.channel === 'WEBSITE' && <p className="reply-notice">Website requests support unsent drafts only. No delivery channel is connected and the supplied phone number does not grant SMS consent.{!detail.draft && <span> {['PENDING','PROCESSING','RETRY'].includes(detail.websiteRequest?.draftStatus || '') ? 'An AI draft is queued for background processing. You can also use Draft reply now.' : 'Use Draft reply to prepare or retry a reply.'}</span>}</p>}
              {draftNotice && <p role="status" className={draftNotice==='New draft ready for review.'?'reply-sr-only':'reply-notice'}>{draftNotice}</p>}
              {detail.conversation.mode === 'CLOSED' ? <div className="composer-lock"><strong>Conversation closed</strong><button type="button" disabled={working} onClick={() => action('REOPEN')}>Reopen conversation</button></div> : <>
                <form onSubmit={send} className="composer reply-composer">
                  <label className="reply-sr-only" htmlFor="reply-editor">{reviewingDraft ? 'Maia draft · Review before sending' : estimateRevisionId ? 'Estimate reply · Review before sending' : 'Write a reply'}</label>
                  <details className="reply-composer-options"><summary aria-label="Reply options" title="Reply options"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></summary><div className="reply-options-menu">
                {!detail.booking && detail.quoteServices.length > 0 && (detail.conversation.mode === 'HUMAN' || detail.conversation.replyMode === 'DRAFT') && (!detail.quote || hasUnbookedEstimate) && <button type="button" disabled={working || requiresReview} aria-expanded={estimateEditorOpen} aria-controls="reply-estimate-editor" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');openEstimateEditor();}}>{detail.quote ? 'Edit estimate' : 'Add estimate'}</button>}
                  {hasUnbookedEstimate && !requiresReview && detail.estimateProgress.status === 'UNSENT' && estimateRevisionId!==detail.quote?.revisionId && <button type="button" disabled={working || Boolean(detail.smsReplyBlockReason)} onClick={prepareEstimateReply}>Prepare estimate</button>}
                    {!requiresReview&&detail.conversation.replyMode==='DRAFT'&&<button type="button" disabled={working} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');setEstimateEditorOpen(false);setDatesOpen(false);setError(null);setInvoiceService(detail.quote?.serviceId||detail.invoiceServices[0]?.id||'');setInvoicePreview(null);setInvoiceOpen(value=>!value);}}>Draft invoice</button>}
                  <button type="button" disabled={working||Boolean(datesBlockReason)} title={datesBlockReason||'Prepare available dates for review; nothing is booked or sent.'} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');openDatesModal();}}>Draft available dates</button>
                  {detail.schedulingProvider==='INTERNAL'&&<button type="button" disabled={working||requiresReview||detail.conversation.replyMode!=='DRAFT'||(!detail.booking&&Boolean(datesBlockReason))} title={!detail.booking&&datesBlockReason?datesBlockReason:'Review the client-selected time before approving a booking.'} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');openDatesModal();}}>Review / book appointment</button>}
                  {datesBlockReason&&<span className="reply-options-reason">{datesBlockReason}</span>}
                    {reviewingDraft&&<button type="button" disabled={working} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');void manageDraft(true);}}>Discard Maia draft</button>}
                    <span>Saving an estimate does not send a message.</span>
                  </div></details>
                  <div className="reply-input-shell">
                  <textarea id="reply-editor" ref={manualReplyRef} aria-label={reviewingDraft ? 'Edit Maia draft' : 'Reply as the studio'} value={replyBody} onChange={event => { if (reviewingDraft && detail.draft) setInlineDraft({ id: detail.draft.id, body: event.target.value }); else { setDraft(event.target.value); if (!event.target.value.trim()) setEstimateRevisionId(null); } }} rows={1} placeholder={requiresReview ? 'Generate a draft to submit for owner review…' : 'Reply as the studio…'} maxLength={1600} disabled={working || Boolean(detail.smsReplyBlockReason) || (requiresReview && !reviewingDraft)} />
                    <div className="reply-inline-actions">{features?.aiReplies&&detail.conversation.replyMode === 'DRAFT' && <button aria-busy={draftAction==='generate'} className="reply-draft-icon" aria-label={draftAction === 'generate' ? 'Preparing draft' : reviewingDraft ? 'Regenerate draft' : 'Draft reply'} type="button" disabled={working} title="Draft a reply to the latest unanswered client message" onClick={() => manageDraft()}>{draftAction==='generate'&&<span className="reply-draft-spinner" aria-hidden="true"/>}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 12-12 4 4L8 24M13 11l4 4M5 3v4M3 5h4M18 1v4M16 3h4M21 17v4M19 19h4" transform="translate(0 -2)"/></svg></button>}<button type="submit" className="reply-send-icon" aria-label={working && !draftAction ? 'Saving…' : requiresReview ? 'Save for review' : `Send ${detail.conversation.channel === 'SMS' ? 'SMS' : 'reply'}`} title={working && !draftAction ? 'Saving…' : requiresReview ? 'Save for review' : `Send ${detail.conversation.channel === 'SMS' ? 'SMS' : 'reply'}`} disabled={detail.conversation.channel === 'WEBSITE' || working || !replyBody.trim() || Boolean(detail.smsReplyBlockReason) || (requiresReview && (!reviewingDraft || inlineDraft?.id !== detail.draft?.id))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></button></div>
                  </div>
                  <p className="reply-character-count">{detail.smsReplyBlockReason ?? `${replyBody.length}/1600`}</p>
                </form>
                    {invoiceOpen&&<ReplyModal title="Draft invoice" busy={working} error={error} onClose={()=>setInvoiceOpen(false)}><section className="reply-estimate-editor reply-invoice-review" aria-label="Draft invoice"><label>Service<select aria-label="Invoice service" disabled={working} value={invoiceService} onChange={event=>{setInvoiceService(event.target.value);setInvoicePreview(null);}}><option value="">Choose service</option>{detail.invoiceServices.map(service=><option key={service.id} value={service.id}>{service.name}</option>)}</select></label>{invoicePreview&&<p><strong>{invoicePreview.serviceName} · ${(invoicePreview.amountCents/100).toFixed(2)}</strong> · {invoicePreview.depositRequired?'Deposit required before confirmation':'Full service price'}</p>}<p>Prepares a Square payment link and an unsent reply for review. No notification or automatic charge. Deposit bookings stay awaiting payment.</p><div className="reply-tools"><button type="button" disabled={working||!invoiceService} onClick={()=>prepareConversationInvoice(Boolean(invoicePreview))}>{working?'Preparing…':invoicePreview?'Prepare invoice & reply':'Review amount'}</button><button type="button" disabled={working} onClick={()=>setInvoiceOpen(false)}>Cancel</button></div></section></ReplyModal>}
                {!detail.booking && detail.quoteServices.length > 0 && (detail.conversation.mode === 'HUMAN' || detail.conversation.replyMode === 'DRAFT') && <>
                  <div className={`reply-estimate ${!detail.quote?'reply-estimate-empty':''}`} aria-label="Artist estimate">
                    <div>{detail.quote ? <><strong>${(detail.quote.priceCents / 100).toFixed(2)} · {detail.quote.durationMinutes} min</strong><span className="reply-estimate-status">{estimateLabel}</span></> : <strong>Artist estimate</strong>}</div>
                    {(!detail.quote || hasUnbookedEstimate) && <button type="button" aria-expanded={estimateEditorOpen} aria-controls="reply-estimate-editor" disabled={working || requiresReview} onClick={openEstimateEditor}>{estimateEditorOpen ? 'Close' : detail.quote ? 'Edit estimate' : 'Add estimate'}</button>}
                  </div>
                  {estimateEditorOpen && <ReplyModal title="Artist estimate" busy={working} error={error} onClose={()=>setEstimateEditorOpen(false)}><div id="reply-estimate-editor" className="reply-estimate-editor quote-controls">
                    <form onSubmit={event => saveQuote(event)}>
                      <label>Service<select required value={quoteService} onChange={event => chooseQuoteService(event.target.value)}><option value="">Select service</option>{detail.quoteServices.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
                      <div className="reply-estimate-fields"><label>Estimate (USD)<input required type="number" min="0" max="100000" step="0.01" value={quotePrice} onChange={event => setQuotePrice(event.target.value)} /></label><label>Minutes<input required type="number" min="1" max="1440" step="1" value={quoteDuration} onChange={event => setQuoteDuration(event.target.value)} /></label></div>
                      <div className="reply-estimate-save"><button disabled={working}>Save &amp; draft estimate</button><a href="/settings/services">Manage services</a></div>
                    </form>
                    <p>Saving places the estimate in the reply box for review. Nothing is sent.</p>
                  </div></ReplyModal>}
                </>}
                <div className="reply-tools">
                </div>
                {!requiresReview && detail.conversation.replyMode === 'DRAFT' && detail.schedulingProvider === 'INTERNAL' && detail.quote && (detail.estimateProgress.status === 'ACCEPTED' || Boolean(detail.quote.startsAt)) && <> <div className="reply-booking-status"><span>{detail.booking ? appointmentDateLabel(detail.booking.startsAt,detail.timezone) : 'Client-selected time'} · {detail.booking?.status==='CONFIRMED'?'Confirmed':detail.booking?.status==='PAYMENT_PENDING'?'Awaiting deposit':'Needs artist review'}</span><button type="button" disabled={working} onClick={()=>{setEstimateEditorOpen(false);setInvoiceOpen(false);setError(null);setDatesOpen(true);}}>Review booking</button></div>{datesOpen&&<ReplyModal title="Dates & booking" busy={working} error={error} onClose={()=>setDatesOpen(false)}><section className="booking-summary" aria-label="Booking">
                  {!detail.booking&&<div className="reply-dates-intro"><p>Prepare the next available dates for this accepted estimate. Nothing is reserved or sent.</p><button type="button" disabled={working||detail.estimateProgress.status!=='ACCEPTED'} onClick={()=>quoteScheduling('AI_SCHEDULE')}>{working?'Checking…':'Prepare dates draft'}</button><hr/><h3>Review client-selected time</h3><p>Only approve a date and time the client has agreed to. Deposit bookings await payment before confirmation.</p></div>}
                  <div className="booking-summary-top"><div><strong>{detail.booking ? appointmentDateLabel(detail.booking.startsAt,detail.timezone) : bookingStart || detail.bookingSuggestion?.localStart ? new Date((bookingStart || detail.bookingSuggestion!.localStart)+':00').toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : 'Choose the agreed time'}</strong><span>{detail.quoteServices.find(service=>service.id===detail.quote?.serviceId)?.name || 'Appointment'} · {detail.quote.durationMinutes} min · ${(detail.quote.priceCents/100).toFixed(2)}</span></div><span className={`booking-status ${detail.booking?.status==='CONFIRMED'?'confirmed':''}`}>{detail.booking?.status==='CONFIRMED'?'Confirmed':detail.booking?.status==='PAYMENT_PENDING'?'Awaiting deposit':'Review time'}</span></div>
                  {detail.booking ? <><p className="booking-next-step">{detail.booking.status==='PAYMENT_PENDING'?'Send the prepared deposit request. Confirmation is drafted after payment.':detail.booking.status==='CONFIRMED'?'Booking saved. Confirmation and consent follow your settings.':'Review this appointment in the calendar.'}</p>{detail.booking.status==='PAYMENT_PENDING' && !detail.draft && <form onSubmit={approveBooking}><button className="booking-primary" disabled={working}>Prepare deposit reply</button></form>}</> : <form onSubmit={approveBooking} className="booking-compact-form">
                    {(bookingEditorOpen || !(bookingStart || detail.bookingSuggestion?.localStart)) && <label>Agreed time ({detail.timezone})<input aria-label="Agreed appointment time" type="datetime-local" required value={bookingStart || detail.bookingSuggestion?.localStart || ''} onChange={event=>setBookingStart(event.target.value)}/></label>}
                    <div className="booking-primary-actions"><button className="booking-primary" disabled={working || !(bookingStart || detail.bookingSuggestion?.localStart)}>{working?'Preparing…':'Approve selected time'}</button><button type="button" onClick={()=>{setBookingEditorOpen(open=>!open);setBookingStart(current=>current||detail.bookingSuggestion?.localStart||'');}}>{bookingEditorOpen?'Done':'Change time'}</button></div>
                    <details className="booking-options"><summary>Booking options</summary><label><input type="checkbox" checked={bookingAutomations} onChange={event=>setBookingAutomations(event.target.checked)}/>Use configured consent and reminders</label></details>
                  </form>}
                </section></ReplyModal>}</>}
                {datesOpen&&detail.schedulingProvider!=='INTERNAL'&&<ReplyModal title="Available dates" busy={working} error={error} onClose={()=>setDatesOpen(false)}><p>Prepare available dates for the accepted estimate. Nothing is booked or sent.</p><button type="button" disabled={working||detail.estimateProgress.status!=='ACCEPTED'} onClick={()=>quoteScheduling('AI_SCHEDULE')}>Prepare dates draft</button></ReplyModal>}
                {requiresReview && <p className="reply-notice">A studio owner must approve and send your draft.</p>}
              </>}
            </section>
          </div>
        </>}
      </section>
    </div>
  </main>;
}
