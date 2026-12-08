export function stripInternalReplyLabel(text: string) {
  return text.replace(/^(?:\s*\*{0,2}\[human artist reply\]\*{0,2}\s*:?\s*)+/i, '').trim();
}

export function approvedEstimateReply(serviceName: string, priceCents: number, durationMinutes: number) {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0 || !Number.isInteger(durationMinutes) || durationMinutes < 1) throw new Error('Save a valid estimate first.');
  const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(priceCents / 100);
  return `The estimate${serviceName ? ` for ${serviceName}` : ''} is ${price}, with an estimated duration of ${durationMinutes} minutes.`;
}

export function preparedEstimateReply(serviceName: string, priceCents: number, durationMinutes: number) {
  return approvedEstimateReply(serviceName, priceCents, durationMinutes) + ' If you would like to proceed, I’ll share available dates.';
}

export function plainArtistReply(text: string, artistName: string) {
  const name = artistName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return stripInternalReplyLabel(text).replace(/\*\*/g, '').replace(new RegExp(`\\s+with ${name}(?=[.!:,\\n]|$)`, 'gi'), '').trim();
}
export function selectsOfferedTime(text: string) {
  return /\b(can do|can take|i.ll take|i can|book|works for me|let.s do)\b/i.test(text) && /\d/.test(text);
}

export function estimateBeforeAvailability(text: string, priceCents: number) {
  const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(priceCents / 100);
  const introduction = `The estimate is ${price}.`;
  return text.startsWith(introduction) ? text : `${introduction}\n\n${text}`;
}
