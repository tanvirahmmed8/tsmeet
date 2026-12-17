import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';

const roomId = '5ce29459-43e0-49d3-b050-d6d22092319e';

test('same-origin pre-join bootstrap forwards the session cookie and preserves backend status', async () => {
  const previousBackendUrl = process.env.BACKEND_URL;
  const previousFetch = globalThis.fetch;
  process.env.BACKEND_URL = 'http://backend:3002';

  const requests: Array<{ url: string; headers: Headers; cache?: RequestCache }> = [];
  globalThis.fetch = async (resource, init) => {
    requests.push({ url: String(resource), headers: new Headers(init?.headers), cache: init?.cache });
    return new Response(JSON.stringify({ media_provider: 'livekit', ended_at: null, is_creator: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    let handler: undefined | ((request: NextRequest, context: { params: Promise<{ roomId: string }> }) => Promise<Response>);
    try {
      const modulePath = '../app/api/rooms/[roomId]/bootstrap/route';
      handler = (await import(modulePath)).GET;
    } catch {
      // The handler is intentionally absent during the red phase.
    }
    assert.ok(handler, 'A room bootstrap route must be available');

    const request = new NextRequest(`https://piameet.powerinai.com/api/rooms/${roomId}/bootstrap`, {
      headers: { Cookie: 'tsmeet_session=room-bound-guest' },
    });
    const response = await handler(request, { params: Promise.resolve({ roomId }) });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { media_provider: 'livekit', ended_at: null, is_creator: false });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, `http://backend:3002/api/rooms/${roomId}/bootstrap`);
    assert.equal(requests[0].headers.get('cookie'), 'tsmeet_session=room-bound-guest');
    assert.equal(requests[0].headers.get('authorization'), null);
    assert.equal(requests[0].cache, 'no-store');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackendUrl === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = previousBackendUrl;
  }
});
