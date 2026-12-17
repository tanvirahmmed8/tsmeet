import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../db';
import { authenticateToken } from '../middleware/auth';
import roomRoutes from '../routes/rooms';

const roomId = '5ce29459-43e0-49d3-b050-d6d22092319e';
const otherRoomId = 'a7f40833-02f1-426a-8936-f2c91c5e95c5';
const secret = 'room-access-test-secret';
const room = {
  id: roomId,
  title: 'Private meeting',
  description: 'Team discussion',
  creator_id: 1,
  created_at: '2026-12-10T08:00:00.000Z',
  ended_at: null,
  is_locked: 0,
  livekit_started_at: null,
  livekit_finished_at: null,
  password_hash: '$2b$10$must-not-appear-in-any-response',
};

test('room details and owner list never expose the password hash', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const originalQuery = pool.query;
  process.env.JWT_SECRET = secret;

  const queries: string[] = [];
  pool.query = (async (sql: string, params: unknown[] = []) => {
    queries.push(sql);
    if (/\bSELECT\s+\*/i.test(sql) || /\bSELECT\b[\s\S]*\bpassword_hash\b/i.test(sql)) {
      throw new Error('Room read queried private columns');
    }
    if (sql.includes('WHERE creator_id =')) {
      return { rows: [room], rowCount: 1 };
    }
    if (sql.includes('FROM rooms') && sql.includes('WHERE rooms.id =')) {
      return {
        rows: [{ ...room, waiting_status: Number(params[1]) === 2 ? 'approved' : 'pending' }],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM rooms') && sql.includes('WHERE id =')) {
      return { rows: params[0] === roomId ? [room] : [], rowCount: params[0] === roomId ? 1 : 0 };
    }
    throw new Error(`Unexpected room query: ${sql}`);
  }) as typeof pool.query;

  const app = express();
  app.use('/api/rooms', authenticateToken, roomRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const session = (userId: number, guest = false, boundRoomId = roomId) =>
    jwt.sign({ userId, ...(guest ? { guest: true, roomId: boundRoomId } : {}) }, secret);
  const get = (path: string, token?: string) => fetch(`${baseUrl}${path}`, {
    headers: token ? { Cookie: `tsmeet_session=${token}` } : {},
  });

  try {
    await t.test('creator can read safe room details', async () => {
      const response = await get(`/api/rooms/${roomId}`, session(1));
      assert.equal(response.status, 200);
      const body = await response.json() as Record<string, unknown>;
      assert.equal(body.title, room.title);
      assert.equal(body.creator_id, 1);
      assert.equal(body.media_provider, 'livekit');
      assert.equal(body.is_locked, false);
      assert.equal(body.password_hash, undefined);
      assert.equal(body.waiting_status, undefined);
    });

    await t.test('admitted participant can read safe room details', async () => {
      const response = await get(`/api/rooms/${roomId}`, session(2));
      assert.equal(response.status, 200);
      assert.equal((await response.json() as Record<string, unknown>).password_hash, undefined);
    });

    await t.test('pending member and pending guest cannot read details', async () => {
      const member = await get(`/api/rooms/${roomId}`, session(3));
      const guest = await get(`/api/rooms/${roomId}`, session(4, true));
      assert.equal(member.status, 403);
      assert.equal(guest.status, 403);
      assert.equal((await guest.json() as Record<string, unknown>).password_hash, undefined);
    });

    await t.test('pre-join bootstrap returns only provider, ended state and own creator status', async () => {
      const response = await get(`/api/rooms/${roomId}/bootstrap`, session(4, true));
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { media_provider: 'livekit', ended_at: null, is_creator: false });
      const creatorResponse = await get(`/api/rooms/${roomId}/bootstrap`, session(1));
      assert.equal(creatorResponse.status, 200);
      assert.deepEqual(await creatorResponse.json(), { media_provider: 'livekit', ended_at: null, is_creator: true });
    });

    await t.test('room-scoped guest cannot bootstrap a different room', async () => {
      const response = await get(`/api/rooms/${otherRoomId}/bootstrap`, session(4, true));
      assert.equal(response.status, 403);
    });

    await t.test('room endpoints require a session', async () => {
      assert.equal((await get(`/api/rooms/${roomId}`)).status, 401);
      assert.equal((await get(`/api/rooms/${roomId}/bootstrap`)).status, 401);
    });

    await t.test('owner list returns safe room data', async () => {
      const response = await get('/api/rooms/user/rooms', session(1));
      assert.equal(response.status, 200);
      const body = await response.json() as Array<Record<string, unknown>>;
      assert.equal(body.length, 1);
      assert.equal(body[0].title, room.title);
      assert.equal(body[0].password_hash, undefined);
    });

    assert.ok(queries.length >= 4);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    pool.query = originalQuery;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
