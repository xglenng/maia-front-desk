export function stripInternalReplyLabel(text: string) {
  return text.replace(/^(?:\s*\*{0,2}\[human artist reply\]\*{0,2}\s*:?\s*)+/i, '').trim();
}

const draftIntroduction = /^(?:(?:sure|certainly|absolutely)[!,.]?\s*)?(?:here(?:['’]s| is)\s+(?:(?:a|an|the|your)\s+)?(?:draft|suggested|proposed)(?:\s+(?:reply|response|message))?(?:\s+(?:for|to|you can|that you can)\b[^\n]{0,160})?|(?:draft|suggested|proposed|client-facing)\s+(?:reply|response|message))\s*[:.!]?$/i;
const draftBoundary = /^(?:-{3,}|\*{3,}|_{3,}|```(?:text|plaintext)?)$/i;
const explicitEditingNote = /^(?:(?:note|editing note)\s*:\s*)?(?:(?:feel free to|you can|please)\s+(?:edit|adjust|customize|review|modify|tweak)\s+(?:this|the)\s+draft\b[^\n]*|let me know if\b[^\n]*\b(?:this|the) draft\b[^\n]*)$/i;
const genericEditingNote = /^let me know if (?:you(?:['’]d| would) like (?:any |me to make any )?(?:changes|adjustments|edits)|you need any (?:changes|adjustments|edits))[.!]?$/i;

// Remove only recognizable outer assistant scaffolding, never interior message
// lines. Generic revision offers stay unless a closing draft delimiter makes
// them an editing note rather than part of the customer's message.
export function stripDraftScaffolding(text: string) {
  const lines = stripInternalReplyLabel(text).replace(/\r\n?/g, '\n').split('\n');
  const trimEdges = () => {
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  };
  const heading = (line:string) => line.trim().replace(/^#{1,6}\s+/, '').replace(/^\*{1,2}|\*{1,2}$/g, '').trim();
  trimEdges();
  let wrapped = false;
  let openingBoundary = false;
  while (lines.length) {
    const first = heading(lines[0]);
    const colon = first.indexOf(':');
    if (colon >= 0 && draftIntroduction.test(first.slice(0, colon))) {
      wrapped = true;
      lines[0] = first.slice(colon + 1).replace(/^\*{1,2}/, '').trim();
    } else if (draftIntroduction.test(first)) { wrapped = true; lines.shift(); }
    else if (wrapped && draftBoundary.test(first)) { openingBoundary = true; lines.shift(); }
    else break;
    trimEdges();
  }
  while (lines.length) {
    const last = heading(lines.at(-1)!);
    const preceding = lines.slice(0, -1).reverse().find(line => line.trim());
    const editingNote = explicitEditingNote.test(last) && (wrapped || /^editing note\s*:/i.test(last) || /\bbefore (?:you )?send(?:ing)?\b/i.test(last));
    if (editingNote || (wrapped && draftBoundary.test(last)) ||
        (wrapped && genericEditingNote.test(last) && ((preceding && draftBoundary.test(preceding.trim())) || (openingBoundary && lines.length === 1)))) {
      lines.pop(); trimEdges();
    } else break;
  }
  let reply = lines.join('\n').trim();
  if (wrapped && ((reply.startsWith('"') && reply.endsWith('"')) || (reply.startsWith('“') && reply.endsWith('”')))) reply = reply.slice(1, -1).trim();
  return reply;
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
  return stripDraftScaffolding(text).replace(/\*\*/g, '').replace(new RegExp(`\\s+with ${name}(?=[.!:,\\n]|$)`, 'gi'), '').trim();
}
export function selectsOfferedTime(text: string) {
  return /\b(can do|can take|i.ll take|i can|book|works for me|let.s do)\b/i.test(text) && /\d/.test(text);
}

export function estimateBeforeAvailability(text: string, priceCents: number) {
  const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(priceCents / 100);
  const introduction = `The estimate is ${price}.`;
  return text.startsWith(introduction) ? text : `${introduction}\n\n${text}`;
}
