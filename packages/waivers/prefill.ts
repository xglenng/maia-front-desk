import type { NativeAnswers, NativeDefinition } from './forms';
import { localDateString } from '@/packages/booking/src/time';

export function consentPrefill(definition: NativeDefinition, input: {
  client: { firstName: string; lastName: string | null; phone: string | null; email: string | null; dateOfBirth: string | null } | null;
  startsAt: Date; endsAt: Date; timezone: string; artistName: string; serviceName: string;
}) {
  const fullName = input.client ? [input.client.firstName, input.client.lastName].filter(Boolean).join(' ').trim() : '';
  const date = localDateString(input.startsAt, input.timezone);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: input.timezone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const displayTime = `${new Intl.DateTimeFormat('en-US', { timeZone: input.timezone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(input.startsAt)}, ${time.format(input.startsAt)} – ${time.format(input.endsAt)}`;
  const values: Record<string, { type: string; value: string | null | undefined }> = {
    client_name: { type: 'FULL_NAME', value: fullName }, minor_name: { type: 'FULL_NAME', value: fullName },
    date_of_birth: { type: 'DATE', value: input.client?.dateOfBirth }, minor_date_of_birth: { type: 'DATE', value: input.client?.dateOfBirth },
    phone: { type: 'PHONE', value: input.client?.phone }, email: { type: 'EMAIL', value: input.client?.email },
    appointment_date: { type: 'DATE', value: date }, appointment_time: { type: 'TEXT', value: time.format(input.startsAt) },
  };
  const answers: NativeAnswers = {};
  for (const field of definition.fields || []) {
    const source = values[field.id];
    if (source && source.type === field.type && source.value) answers[field.id] = source.value;
  }
  // Only the requested client fields are exposed; no notes, address guesses, signatures or agreements.
  return { answers, appointment: { displayTime, artistName: input.artistName, serviceName: input.serviceName } };
}
