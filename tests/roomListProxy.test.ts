import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { GET, POST } from '../app/api/rooms/route';

test('room list and create proxies forward the frontend session cookie', async () => {
  const previousBackendUrl = process.env.BACKEND_URL;
  const previousFetch = globalThis.fetch;
  process.env.BACKEND_URL = 'http://backend:3002';
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (resource, init) => {
    requests.push({ url: String(resource), init });
    return Response.json(init?.method === 'POST' ? { id: 'new-room' } : []);
  };

  try {
    const cookie = 'tsmeet_session=signed-in-owner';
    const listResponse = await GET(new NextRequest('https://piameet.powerinai.com/api/rooms', {
      headers: { Cookie: cookie },
    }));
    const createResponse = await POST(new NextRequest('https://piameet.powerinai.com/api/rooms', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Team sync' }),
    }));

    assert.equal(listResponse.status, 200);
    assert.equal(createResponse.status, 200);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, 'http://backend:3002/api/rooms/user/rooms');
    assert.equal(new Headers(requests[0].init?.headers).get('cookie'), cookie);
    assert.equal(new Headers(requests[1].init?.headers).get('cookie'), cookie);
    assert.equal(requests[0].init?.cache, 'no-store');
    assert.equal(requests[1].init?.cache, 'no-store');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackendUrl === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = previousBackendUrl;
  }
});
