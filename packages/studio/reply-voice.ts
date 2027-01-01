export const replyVoicePresets = {
  'First person': 'Reply in first person using “I” for how you can help and “we” for studio services and policies. Avoid referring to the studio as a separate third party. Never claim to be the artist or promise to perform a service yourself.',
  'Shop assistant': 'Reply as Maia, the studio’s shop assistant. Use “I” for help you can provide and “our team” for actions that need a staff member. Never claim to be the artist or promise a staff action you cannot confirm.',
} as const;

export type ReplyVoice = keyof typeof replyVoicePresets;

export function replyVoice(instructions: string | null): ReplyVoice | undefined {
  const lines = (instructions ?? '').split('\n').map(line => line.trim());
  return (Object.keys(replyVoicePresets) as ReplyVoice[]).find(key => lines.includes(replyVoicePresets[key]));
}

export function withReplyVoice(instructions: string | null, voice: ReplyVoice) {
  const otherInstructions = (instructions ?? '').split('\n')
    .filter(line => !Object.values(replyVoicePresets).some(preset => preset === line.trim()))
    .join('\n').trim();
  return [otherInstructions, replyVoicePresets[voice]].filter(Boolean).join('\n\n');
}
