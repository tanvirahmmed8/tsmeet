'use client';

import { toast } from 'sonner';
import { meetingLinkFor, writeMeetingLink, type MeetingLinkCopyResult } from '@/lib/meetingLink';

/**
 * Copies a meeting link and always tells the user what happened. On failure the
 * link is shown as selectable text so it can be copied by hand.
 * Requires a <Toaster /> on the page (inside the fullscreen root for meetings).
 */
export async function copyMeetingLinkWithFeedback(roomId: string): Promise<MeetingLinkCopyResult> {
  const link = meetingLinkFor(roomId, window.location.origin);
  const result = await writeMeetingLink(link, typeof navigator === 'undefined' ? undefined : navigator.clipboard);
  if (result.ok) {
    toast.success('Meeting link copied', { id: 'meeting-link-copy', description: link });
  } else {
    toast.error("Couldn't copy the meeting link", {
      id: 'meeting-link-copy',
      duration: 12000,
      description: (
        <span className="block">
          Copy it manually:{' '}
          <span className="select-all break-all font-mono text-xs" data-testid="meeting-link-fallback">{link}</span>
        </span>
      ),
    });
  }
  return result;
}
