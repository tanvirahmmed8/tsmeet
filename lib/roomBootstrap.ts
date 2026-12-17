export type RoomBootstrap = {
  media_provider: 'livekit' | 'mesh';
  ended_at: string | null;
  is_creator: boolean;
};

export async function fetchRoomBootstrap(roomId: string): Promise<RoomBootstrap> {
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/bootstrap`, {
    credentials: 'include',
    cache: 'no-store',
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
      ? body.error
      : 'Unable to load this meeting';
    throw new Error(message);
  }

  if (!body || typeof body !== 'object' || !('media_provider' in body) ||
      (body.media_provider !== 'livekit' && body.media_provider !== 'mesh') ||
      !('ended_at' in body) || (body.ended_at !== null && typeof body.ended_at !== 'string') ||
      !('is_creator' in body) || typeof body.is_creator !== 'boolean') {
    throw new Error('Invalid room bootstrap response');
  }

  return {
    media_provider: body.media_provider,
    ended_at: body.ended_at,
    is_creator: body.is_creator,
  };
}
