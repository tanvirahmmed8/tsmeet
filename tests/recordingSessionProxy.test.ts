import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { GET as listRecordings } from '../app/api/recordings/route';
import { DELETE as deleteRecording } from '../app/api/recordings/[recordingId]/route';
import { GET as activeRecording } from '../app/api/recordings/rooms/[roomId]/active/route';
import { POST as startRecording } from '../app/api/recordings/sessions/start/route';
import { POST as recordingAction } from '../app/api/recordings/sessions/[sessionId]/[action]/route';

test('all recording lifecycle and archive proxies forward the HttpOnly session cookie', async () => {
  const previousBackendUrl = process.env.BACKEND_URL;
  const previousFetch = globalThis.fetch;
  process.env.BACKEND_URL = 'http://backend:3002';
  const requests: Array<{ url: string; cookie: string | null }> = [];
  globalThis.fetch = async (resource, init) => {
    requests.push({ url: String(resource), cookie: new Headers(init?.headers).get('cookie') });
    return Response.json({ ok: true });
  };

  const cookie = 'tsmeet_session=host-session';
  const request = (path: string, method = 'GET') => new NextRequest(`http://localhost:3001${path}`, {
    method,
    headers: { cookie },
    ...(method === 'POST' ? { body: JSON.stringify({ roomId: 'room-1', consentConfirmed: true }) } : {}),
  });
  try {
    await listRecordings(request('/api/recordings'));
    await deleteRecording(request('/api/recordings/rec-1', 'DELETE'), {
      params: Promise.resolve({ recordingId: 'rec-1' }),
    });
    await activeRecording(request('/api/recordings/rooms/room-1/active'), {
      params: Promise.resolve({ roomId: 'room-1' }),
    });
    await startRecording(request('/api/recordings/sessions/start', 'POST'));
    await recordingAction(request('/api/recordings/sessions/session-1/stop', 'POST'), {
      params: Promise.resolve({ sessionId: 'session-1', action: 'stop' }),
    });
    assert.equal(requests.length, 5);
    for (const forwarded of requests) assert.equal(forwarded.cookie, cookie, forwarded.url);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackendUrl === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = previousBackendUrl;
  }
});
