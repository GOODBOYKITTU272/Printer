/**
 * Format integer quantity with exact singular/plural label.
 */
export function formatCount(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Format ETA seconds concisely for live queue badges.
 */
export function formatEta(seconds: number): string {
  const safe = Math.max(1, Math.round(seconds));
  if (safe < 60) return `~${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`;
}

/**
 * Return remaining whole minutes until expiry ISO timestamp, or null once expired.
 */
export function formatRemainingMinutes(
  expiresAtIso: string | null | undefined,
  nowMs = Date.now()
): string | null {
  if (!expiresAtIso) return null;
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null;
  const mins = Math.max(1, Math.ceil(diffMs / 60_000));
  return `${mins} min`;
}
