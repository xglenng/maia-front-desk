import { addLocalDays, localDateString, parseSchedulingDate } from '@/packages/scheduling/square/time';
import { acceptsOfferedBooking } from './booking-approval-policy';
import { explicitQuoteAgreement } from './quote-policy';

type SelectionMessage = { id: string; senderType: string; content: string; createdAt: Date | string };
export type BookingSuggestion = { localStart: string; sourceMessageId: string; evidenceMessageId: string };

/** A review-only suggestion. Never interprets customer text as an instruction to book. */
export function conversationBookingSuggestion(rows: SelectionMessage[], timeZone: string, now = new Date(), since?: Date | string): BookingSuggestion | null {
  const messages = rows.filter(row => !since || new Date(row.createdAt) >= new Date(since));
  const latest = messages.at(-1);
  if (!latest || latest.senderType !== 'CLIENT') return null;
  const previous = messages.at(-2);
  if (!previous || !['ARTIST', 'OWNER', 'AI'].includes(previous.senderType) || /\b(?:not available|unavailable|fully booked|no openings?)\b/i.test(previous.content)) return null;
  const text = latest.content.trim();
  if (/\?|\b(?:if|unless|but|instead|cancel|not|don['’]t|do not)\b/i.test(text)) return null;
  const selected = parseSingleTime(text, timeZone, new Date(latest.createdAt));
  // A stated selection must be affirmative, not merely a question about availability.
  const affirmative = acceptsOfferedBooking(text) || explicitQuoteAgreement(text) || /\b(?:i['’]ll take|i will take|book|let['’]s do|works for me|that works)\b/i.test(text);
  const namedTimeWorks = /\b\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\s+works(?: for me)?[.! ]*$/i.test(text);
  if (!affirmative && !namedTimeWorks) return null;
  // Resolve a weekday/time against the actual list offered, including omitted AM/PM.
  const weekday = text.match(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/i)?.[1];
  const clocks = [...text.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?![\d:])/gi)];
  if (weekday && clocks.length === 1 && previous.content.includes('\n') && (affirmative || namedTimeWorks)) {
    const clock = clocks[0], hour = Number(clock[1]), minute = Number(clock[2] || 0);
    if (hour >= 1 && hour <= 12 && minute < 60) {
      const candidates = previous.content.split('\n').map(line => parseSingleTime(line, timeZone, new Date(previous.createdAt))).filter((value): value is string => Boolean(value));
      const matches = [...new Set(candidates)].filter(value => {
        const offeredHour = Number(value.slice(11,13));
        const offeredDay = new Date(value.slice(0,10)+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long'});
        return offeredDay.toLowerCase() === weekday.toLowerCase() && Number(value.slice(14,16)) === minute && (clock[3] ? offeredHour === hour%12+(/^p/i.test(clock[3])?12:0) : offeredHour%12 === hour%12);
      }).filter(value => parseSchedulingDate(value, timeZone) > now);
      if (matches.length === 1) return { localStart: matches[0], sourceMessageId: latest.id, evidenceMessageId: previous.id };
      return null;
    }
  }
  const offered = parseSingleTime(previous.content, timeZone, new Date(previous.createdAt));
  // If the client names a time, do not silently fall back to a different artist offer.
  const hasClock = /\b\d{1,2}(?::\d{2}|\s*[ap]\.?m\.?)\b/i.test(text);
  const result = hasClock ? selected : offered;
  if (!result || (selected && offered && selected !== offered)) return null;
  const start = parseSchedulingDate(result, timeZone);
  if (start <= now) return null;
  return { localStart: result, sourceMessageId: latest.id, evidenceMessageId: hasClock ? latest.id : previous.id };
}

function parseSingleTime(text: string, timeZone: string, reference: Date): string | null {
  const clocks = [...text.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b|\b((?:1[3-9]|2[0-3])):(\d{2})\b/gi)];
  if (clocks.length !== 1) return null;
  const clock = clocks[0];
  let hour = Number(clock[1] ?? clock[4]);
  const minute = Number(clock[2] ?? clock[5] ?? 0);
  if (minute > 59 || (clock[3] && (hour < 1 || hour > 12))) return null;
  if (clock[3]) hour = hour % 12 + (/^p/i.test(clock[3]) ? 12 : 0);
  let date: Date;
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  const relative = text.match(/\b(today|tomorrow)\b/gi);
  const calendar = text.match(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi);
  const weekdays = text.match(/\b(?:next\s+)?(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/gi);
  if ((iso?.length || 0) + (relative?.length || 0) + (calendar?.length || 0) > 1 || (weekdays?.length || 0) > 1) return null;
  try {
    if (iso?.length) date = parseSchedulingDate(iso[0], timeZone, reference);
    else if (calendar?.length) date = parseSchedulingDate(calendar[0], timeZone, reference);
    else if (relative?.length) date = addLocalDays(reference, /^tomorrow$/i.test(relative[0]) ? 1 : 0, timeZone);
    else if (weekdays?.length) {
      // “next Thursday” has two common interpretations; leave it for review.
      if (/^next /i.test(weekdays[0])) return null;
      const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
      const current = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' }).format(reference);
      date = addLocalDays(reference, (days.findIndex(day => day.toLowerCase() === weekdays[0].toLowerCase()) - days.indexOf(current) + 7) % 7, timeZone);
    } else return null;
    // An explicit weekday alongside a date is a consistency check, not another guess.
    if (weekdays?.length && new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' }).format(date).toLowerCase() !== weekdays[0].toLowerCase()) return null;
    const local = `${localDateString(date, timeZone)}T${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
    const parsed = parseSchedulingDate(local, timeZone);
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const rendered = formatter.format(parsed);
    // Repeated clock times during a daylight-saving rollback need explicit review.
    if ([-120,-90,-60,-30,30,60,90,120].some(minutes => formatter.format(new Date(parsed.getTime() + minutes * 60000)) === rendered)) return null;
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(parsed).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}` === local ? local : null;
  } catch { return null; }
}
