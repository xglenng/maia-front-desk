import { availabilityOptions } from '@/packages/scheduling/presentation';
import { explicitQuoteAgreement } from './quote-policy';
export type EstimateSnapshot = { revisionId: string; serviceId: string; priceCents: number; durationMinutes: number };
type EvidenceMessage = { id: string; senderType: string; role: string; content: string; createdAt: Date; metadata: unknown };
// Only unqualified agreement to the current sent estimate may unlock dates.
function clearEstimateAgreement(value:string){
 const text=value.trim().replace(/[’]/g,"'").replace(/\s+/g,' ');
 return explicitQuoteAgreement(text)||/^(?:(?:ok(?:ay)?[,.! ]+)?(?:that )?sounds good(?: to me)?|i accept|yes,? please|(?:yes|yeah|yep|sure|absolutely|perfect|great)(?:,? (?:that works(?: for me)?|let's (?:do it|proceed|book it)))?|(?:that|the) (?:price|estimate|quote) (?:works for me|sounds good|is fine|is good)|(?:i'm|i am) (?:happy|good|fine) with (?:that|the (?:price|estimate|quote))|i (?:accept|agree to) (?:that|the (?:estimate|quote|price))|works for me|looks good|that's (?:fine|good))[.! ]*$/i.test(text);
}
export function acceptsSentEstimate(text: string) {
 if(clearEstimateAgreement(text))return true;
 const parts=text.trim().match(/^(.+?)[.!]\s+(.+)$/);
 if(!parts||!clearEstimateAgreement(parts[1]))return false;
 if(clearEstimateAgreement(parts[2]))return true;
 return /^(?:do you have (?:any )?(?:openings?|availability)|are you available|is .+ available|can (?:we|i) (?:book|schedule)|what (?:dates|times|days) (?:are|do)|when (?:are you|can we)).*\?$/i.test(parts[2])&&
 !/\b(?:but|if|unless|price|cost|cheaper|discount|instead|only|cancel)\b|[$€£]|\b\d+\s*(?:dollars?|minutes?|hours?)\b/i.test(parts[2]);
}
export function estimateProgress(quote: EstimateSnapshot | null, rows: EvidenceMessage[]) {
  if (!quote) return { status: 'UNSENT' as const };
  const same = (value: unknown) => { const v = value as Partial<EstimateSnapshot> | undefined; return v?.revisionId === quote.revisionId && v.serviceId === quote.serviceId && v.priceCents === quote.priceCents && v.durationMinutes === quote.durationMinutes; };
  const sent = rows.filter(row => { const m = row.metadata as { estimate?: unknown; status?: string } | null; return row.role === 'assistant' && row.senderType !== 'CLIENT' && same(m?.estimate) && ['sent','delivered','read','queued','accepted','sending'].includes(m?.status || ''); }).at(-1);
  if (!sent) return { status: 'UNSENT' as const };
  const subsequent = rows.filter(row => row.createdAt > sent.createdAt);
  // Acceptance must answer this estimate, not another intervening artist question.
  const first = subsequent[0];
  const response = subsequent.filter(row => row.senderType === 'CLIENT' && row.role === 'user' && (/^(i accept the estimate|the estimate works for me)[.! ]*$/i.test(row.content.trim()) || (row.id === first?.id && acceptsSentEstimate(row.content)))).at(-1);
  const latestClient = subsequent.filter(row => row.senderType === 'CLIENT' && row.role === 'user').at(-1);
  const rejected = latestClient && /^(no|no thanks|i (?:don.t|do not) accept(?: the estimate)?|cancel(?: the estimate)?)[.! ]*$/i.test(latestClient.content.trim());
  if (response && !rejected) return { status: 'ACCEPTED' as const, sentMessageId: sent.id, acceptedMessageId: response.id };
  return { status: 'AWAITING_ACCEPTANCE' as const, sentMessageId: sent.id };
}
export function datesDraft(slots: Array<{ start: string }>, timeZone: string) {
  const format = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone });
  const selected = availabilityOptions(slots, slot => slot.start, timeZone);
  return selected.length ? `Here are my available dates:\n${selected.map(slot => `• ${format.format(new Date(slot.start))}`).join('\n')}\nWhich time works for you? These times are not reserved yet.` : null;
}
