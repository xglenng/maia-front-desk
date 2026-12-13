import { localDateString } from '../booking/src/time';
export function calendarMinute(value: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value));
  return Number(parts.find(part => part.type === 'hour')?.value) * 60 + Number(parts.find(part => part.type === 'minute')?.value);
}
export function calendarBlock(startsAt: string, endsAt: string, timeZone: string, firstHour = 9) {
  const start = calendarMinute(startsAt, timeZone);
  const duration = Math.max(1, (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000);
  return { top: start - firstHour * 60, height: duration };
}

/** Grid positions use 72 pixels per hour, in the studio's timezone. */
export function calendarNowMarker(now: Date, timeZone: string, visibleDays: string[], firstHour: number, lastHour: number) {
  const day = localDateString(now, timeZone);
  const minute = calendarMinute(now.toISOString(), timeZone);
  if (!visibleDays.includes(day) || minute < firstHour * 60 || minute >= lastHour * 60) return null;
  return { day, top: (minute - firstHour * 60) * 1.2,
    label: now.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }) };
}
