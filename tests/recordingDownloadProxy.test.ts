import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { GET } from '../app/api/recordings/[recordingId]/[kind]/route';

const recordingId = 'd25d2e9b-4bd3-40c1-a5b8-e8d640ac89b0';

test('recording download preserves the signed-storage redirect without fetching storage server-side', async () => {
  const previousBackendUrl = process.env.BACKEND_URL;
  const previousFetch = globalThis.fetch;
  process.env.BACKEND_URL = 'http://backend:3002';
  const signedUrl = 'http://localhost:9100/tsmeet-recordings/rooms/test/segment-0000.mp4?X-Amz-Signature=example';
  const requests: string[] = [];
  globalThis.fetch = async (resource) => {
    requests.push(String(resource));
    return new Response(null, { status: 302, headers: { Location: signedUrl } });
  };

  try {
    const request = new NextRequest(`http://localhost:3001/api/recordings/${recordingId}/video?segment=1`, {
      headers: { cookie: 'tsmeet_session=owner' },
    });
    const response = await GET(request, { params: Promise.resolve({ recordingId, kind: 'video' }) });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), signedUrl);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(requests, [`http://backend:3002/api/recordings/${recordingId}/video?segment=1`]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBackendUrl === undefined) delete process.env.BACKEND_URL;
    else process.env.BACKEND_URL = previousBackendUrl;
  }
});

test('recording download preserves backend authorization failures', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: 'You do not have access to this recording' }, { status: 403 });
  try {
    const request = new NextRequest(`http://localhost:3001/api/recordings/${recordingId}/video`);
    const response = await GET(request, { params: Promise.resolve({ recordingId, kind: 'video' }) });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'You do not have access to this recording' });
    assert.equal(response.headers.get('location'), null);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
