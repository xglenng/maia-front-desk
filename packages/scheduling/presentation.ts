import type { AvailabilitySlot } from './types';

export type PresentedAvailabilitySlot = AvailabilitySlot & {
  localStart: string;
  localEnd: string;
  timezone: string;
};

export function presentAvailabilitySlot(slot: AvailabilitySlot, timeZone: string): PresentedAvailabilitySlot {
  return {
    ...slot,
    localStart: formatAvailabilityDateTime(slot.start, timeZone),
    localEnd: formatAvailabilityDateTime(slot.end, timeZone),
    timezone: timeZone,
  };
}

function formatAvailabilityDateTime(value: string, timeZone: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  }).format(date);
}
/** Prefer distinct local days, then fill remaining choices with real same-day openings. */
export function availabilityOptions<T>(slots: T[], start: (slot: T) => string, timeZone: string, limit = 3): T[] {
  const ordered = [...new Map(slots.map(slot => [start(slot), slot])).values()].sort((a, b) => start(a).localeCompare(start(b)));
  const format = new Intl.DateTimeFormat('en-CA', { timeZone });
  const days = new Set<string>();
  const preferred = ordered.filter(slot => {
    const day = format.format(new Date(start(slot)));
    if (days.has(day)) return false;
    days.add(day); return true;
  }).slice(0, limit);
  const chosen = new Set(preferred.map(start));
  return [...preferred, ...ordered.filter(slot => !chosen.has(start(slot)))].slice(0, limit)
    .sort((a, b) => start(a).localeCompare(start(b)));
}
