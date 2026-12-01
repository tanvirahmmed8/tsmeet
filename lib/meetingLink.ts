/** Canonical shareable meeting URL. Never derived from location.href, which may carry query state. */
export function meetingLinkFor(roomId: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}/room/${encodeURIComponent(roomId)}`;
}

export type MeetingLinkCopyResult =
  | { ok: true; link: string }
  | { ok: false; link: string; reason: string };

/**
 * Writes the link and reports the outcome instead of throwing. Clipboard writes
 * reject when the page lacks focus, permission is denied, or the origin is not
 * secure (for example plain http on a LAN address).
 */
export async function writeMeetingLink(
  link: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined,
): Promise<MeetingLinkCopyResult> {
  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return { ok: false, link, reason: 'Clipboard access is not available in this browser.' };
  }
  try {
    await clipboard.writeText(link);
    return { ok: true, link };
  } catch (error) {
    const reason = error instanceof Error && error.message ? error.message : 'Clipboard access was blocked.';
    return { ok: false, link, reason };
  }
}
