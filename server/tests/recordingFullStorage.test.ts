import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { pool } from '../db';
import { createUserRecordingRoutes } from '../routes/recordings';
import { RecordingSessionManager } from '../services/recordingSessionManager';

test('recording start fails with HTTP 507 before Egress when storage is full', async () => {
  const originalQuery = pool.query;
  const originalQuota = process.env.RECORDING_STORAGE_QUOTA_BYTES;
  process.env.RECORDING_STORAGE_QUOTA_BYTES = '0';
  (pool as any).query = async (sql: string) => {
    if (sql.includes('SELECT * FROM rooms')) {
      return { rows: [{ id: 'full-storage-room', creator_id: 'creator' }] };
    }
    if (sql.includes('SUM(recording_segments.size_bytes)')) {
      return { rows: [{ used_bytes: 0 }] };
    }
    if (sql.includes('FROM recordings r')) {
      return { rows: [{ id: 'test-recording', creator_id: 'creator' }] };
    }
    if (sql.includes('SELECT object_key FROM recording_segments')) {
      return { rows: [] };
    }
    throw new Error(`Unexpected database query: ${sql}`);
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).userId = req.header('x-test-user-id') || 'creator';
    next();
  });
  const server = createServer(app);
  const io = new SocketServer(server);
  app.use('/recordings', createUserRecordingRoutes(io, new RecordingSessionManager()));

  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind');
    const response = await fetch(`http://127.0.0.1:${address.port}/recordings/sessions/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomId: 'full-storage-room', consentConfirmed: true }),
    });
    assert.equal(response.status, 507);
    assert.deepEqual(await response.json(), {
      error: 'Recording storage quota exceeded',
      code: 'RECORDING_STORAGE_FULL',
    });
    // Express 5 disallows the old inline-regex route. Preserve both artifact
    // URLs (including trailing slashes) while rejecting any other kind.
    for (const kind of ['audio', 'video', 'audio/', 'video/']) {
      const artifact = await fetch(`http://127.0.0.1:${address.port}/recordings/test-recording/${kind}`);
      assert.equal(artifact.status, 404);
      assert.deepEqual(await artifact.json(), {
        error: `${kind.startsWith('audio') ? 'audio' : 'video'} artifact is not available`,
      });
    }
    const invalid = await fetch(`http://127.0.0.1:${address.port}/recordings/test-recording/invalid`);
    assert.equal(invalid.status, 404);
    assert.match(invalid.headers.get('content-type') ?? '', /text\/html/);

    // Ownership is checked before issuing signed URLs, listing segments,
    // deleting artifacts, or invoking Egress for another user's room.
    const outsiderHeaders = { 'x-test-user-id': 'outsider' };
    for (const path of [
      '/recordings/test-recording/video',
      '/recordings/test-recording/segments',
      '/recordings/test-recording',
      '/recordings/rooms/full-storage-room/active',
    ]) {
      const method = path === '/recordings/test-recording' ? 'DELETE' : 'GET';
      const denied = await fetch(`http://127.0.0.1:${address.port}${path}`, { method, headers: outsiderHeaders });
      assert.equal(denied.status, 403, `${method} ${path}`);
    }
    const deniedStart = await fetch(`http://127.0.0.1:${address.port}/recordings/sessions/start`, {
      method: 'POST',
      headers: { ...outsiderHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ roomId: 'full-storage-room', consentConfirmed: true }),
    });
    assert.equal(deniedStart.status, 403);
  } finally {
    await io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    (pool as any).query = originalQuery;
    if (originalQuota === undefined) delete process.env.RECORDING_STORAGE_QUOTA_BYTES;
    else process.env.RECORDING_STORAGE_QUOTA_BYTES = originalQuota;
  }
});
