'use client';

import { useLiveKitRoom, type HostSpotlight } from './useLiveKitRoom';
import { useWebRTC } from './useWebRTC';

export type MeetingMediaProvider = 'mesh' | 'livekit' | null;

export function useMeetingMedia(
  provider: MeetingMediaProvider,
  roomId: string,
  userId: string,
  config: {
    signalingServer: string;
    userName?: string;
    pinnedParticipantId?: string | null;
    activeSpeakerId?: string | null;
  }
) {
  const livekit = useLiveKitRoom(roomId, userId, {
    ...config,
    enabled: provider === 'livekit',
  });
  const mesh = useWebRTC(roomId, userId, {
    signalingServer: config.signalingServer,
    userName: config.userName,
    enabled: provider === 'mesh',
  });

  if (provider === 'mesh') {
    return {
      ...mesh,
      livekitRoom: undefined,
      hostSpotlight: null as HostSpotlight | null,
      setHostSpotlightForParticipant: (_targetSocketId: string, _layout: 'spotlight' | 'sidebar') => undefined,
      clearHostSpotlight: () => undefined,
      setHostLayout: (_layout: 'gallery' | 'spotlight' | 'sidebar', _targetSocketId?: string) => undefined,
    };
  }
  return livekit;
}
