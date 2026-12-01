/**
 * Presentation helpers for host-facing waiting-room and unmute requests.
 * Request payloads carry only a socket id, user id and display name, so the
 * time a request was first seen in this browser is the only extra context.
 */

/** Keeps first-seen timestamps for live request keys; drops keys that are gone. */
export function trackFirstSeen(
  current: Record<string, number>,
  liveKeys: string[],
  now: number,
): Record<string, number> {
  let changed = liveKeys.length !== Object.keys(current).length;
  const next: Record<string, number> = {};
  for (const key of liveKeys) {
    if (current[key] === undefined) changed = true;
    next[key] = current[key] ?? now;
  }
  return changed ? next : current;
}

/** Requests are appended as they arrive, so the newest is last. */
export function latestRequest<T>(items: readonly T[]): T | null {
  return items.length ? items[items.length - 1] : null;
}

export function waitingSummary(joinCount: number, unmuteCount: number): { total: number; text: string } {
  const parts: string[] = [];
  if (joinCount > 0) parts.push(`${joinCount} waiting to join`);
  if (unmuteCount > 0) parts.push(`${unmuteCount} ${unmuteCount === 1 ? 'unmute request' : 'unmute requests'}`);
  return { total: joinCount + unmuteCount, text: parts.join(', ') };
}

export function describeRequestTime(
  firstSeenMs: number | undefined,
  options: { locale?: string; timeZone?: string } = {},
): string {
  if (firstSeenMs === undefined) return 'Waiting';
  const time = new Intl.DateTimeFormat(options.locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: options.timeZone,
  }).format(firstSeenMs);
  return `Asked at ${time}`;
}
