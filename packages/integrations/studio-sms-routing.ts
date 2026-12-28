export function sharedSmsArtist(artistIds: string[], frontDeskArtistId: string) {
  const candidates = new Set(artistIds);
  if (candidates.size === 1) {
    return { artistId: artistIds[0], needsReview: false };
  }
  return { artistId: frontDeskArtistId, needsReview: true };
}
