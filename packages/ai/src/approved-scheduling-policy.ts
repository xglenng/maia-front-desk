/** Quote scheduling must use the artist's recorded service, never a guessed search result. */
export function approvedAvailabilityInput<T extends { serviceId: string; artistPreference?: string }>(input: T, quote: { action: string; serviceId: string } | null) {
  return (quote?.action === 'QUOTE_AI_SCHEDULING' || quote?.action === 'QUOTE_APPROVED') ? { ...input, serviceId: quote.serviceId, artistPreference: undefined } : input;
}

export function isRecordedBooking(result: unknown): result is { appointmentId: string; status: string } {
  if (!result || typeof result !== 'object') return false;
  const value = result as Record<string, unknown>;
  return typeof value.appointmentId === 'string' && ['CONFIRMED', 'PAYMENT_PENDING', 'HELD'].includes(String(value.status));
}

/** Native quote bookings use approved duration, not the catalog default or model input. */
export function approvedQuoteWindow(start: string, durationMinutes: number, now = new Date()) {
  const startsAt = new Date(start);
  if (!Number.isFinite(startsAt.getTime()) || startsAt <= now || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) return null;
  return { startsAt, endsAt: new Date(startsAt.getTime() + durationMinutes * 60000) };
}
