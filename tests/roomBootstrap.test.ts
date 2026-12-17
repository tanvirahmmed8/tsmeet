import assert from 'node:assert/strict';
import test from 'node:test';

const roomId = '5ce29459-43e0-49d3-b050-d6d22092319e';

test('meeting bootstrap gets safe pre-join data through the same-origin proxy', async () => {
  const previousFetch = globalThis.fetch;
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (resource, init) => {
    requests.push({ url: String(resource), init });
    return Response.json({ media_provider: 'livekit', ended_at: null, is_creator: true });
  };

  try {
    let fetchRoomBootstrap: undefined | ((id: string) => Promise<unknown>);
    try {
      const modulePath = '../lib/roomBootstrap';
      fetchRoomBootstrap = (await import(modulePath)).fetchRoomBootstrap;
    } catch {
      // The helper is intentionally absent during the red phase.
    }
    assert.ok(fetchRoomBootstrap, 'Meeting bootstrap helper must be available');

    assert.deepEqual(await fetchRoomBootstrap(roomId), {
      media_provider: 'livekit', ended_at: null, is_creator: true,
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, `/api/rooms/${roomId}/bootstrap`);
    assert.equal(requests[0].init?.credentials, 'include');
    assert.equal(requests[0].init?.cache, 'no-store');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('meeting bootstrap rejects failed or invalid responses instead of attempting join', async () => {
  const modulePath = '../lib/roomBootstrap';
  const { fetchRoomBootstrap } = await import(modulePath);
  const previousFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: 'Room not found' }, { status: 404 });
    await assert.rejects(fetchRoomBootstrap(roomId), /Room not found/);

    globalThis.fetch = async () => Response.json({ media_provider: 'livekit', ended_at: null });
    await assert.rejects(fetchRoomBootstrap(roomId), /Invalid room bootstrap response/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
