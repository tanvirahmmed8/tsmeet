import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../db';
import authRoutes from '../routes/auth';
import roomRoutes from '../routes/rooms';
import { loginSchema, registerSchema } from '../services/authValidation';
import { verifyStoredPassword } from '../services/passwordPolicy';

test('registration rejects passwords that exceed 72 UTF-8 bytes, not 72 characters', async () => {
  const originalQuery = pool.query;
  pool.query = (async () => { throw new Error('Invalid password reached the database'); }) as typeof pool.query;
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    assert.equal(registerSchema.safeParse({ email: 'host@example.test', name: 'Host', password: '🔒'.repeat(19) }).success, false);
    const url = `http://127.0.0.1:${address.port}/api/auth/register`;
    for (const password of ['a'.repeat(73), '🔒'.repeat(19)]) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'host@example.test', name: 'Host', password }),
      });
      assert.equal(response.status, 400);
      assert.match((await response.json() as { error: string }).error, /72 UTF-8 bytes/);
    }
    assert.equal(registerSchema.safeParse({ email: 'host@example.test', name: 'Host', password: '🔒'.repeat(18) }).success, true);
    assert.equal(loginSchema.safeParse({ email: 'host@example.test', password: '🔒'.repeat(19) }).success, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    pool.query = originalQuery;
  }
});

test('new account password rejects suffix collisions without blocking legacy bcrypt login', async () => {
  const originalQuery = pool.query;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'password-policy-test-secret';
  let createdHash: string | null = null;
  const legacyPassword = 'L'.repeat(72) + 'old-suffix';
  const legacyHash = bcrypt.hashSync(legacyPassword, 4);
  pool.query = (async (sql: string, params: unknown[] = []) => {
    if (sql.includes('SELECT') && sql.includes('FROM users WHERE email')) {
      const email = String(params[0]);
      if (email === 'new@example.test' && createdHash) {
        return { rows: [{ id: 1, email, name: 'New', password_hash: createdHash }], rowCount: 1 };
      }
      if (email === 'legacy@example.test') {
        return { rows: [{ id: 2, email, name: 'Legacy', password_hash: legacyHash }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('INSERT INTO users')) {
      createdHash = String(params[1]);
      return { rows: [{ id: 1, email: 'new@example.test', name: 'New' }], rowCount: 1 };
    }
    throw new Error(`Unexpected query: ${sql}`);
  }) as typeof pool.query;

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/api/auth`;
  const post = (path: string, body: object) => fetch(`${url}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  try {
    const password = 'N'.repeat(72);
    assert.equal((await post('/register', { email: 'new@example.test', name: 'New', password })).status, 201);
    assert.equal((await post('/login', { email: 'new@example.test', password })).status, 200);
    assert.equal((await post('/login', { email: 'new@example.test', password: password + 'extra' })).status, 401);
    assert.equal((await post('/login', { email: 'legacy@example.test', password: legacyPassword })).status, 200);
    assert.equal((await post('/login', { email: 'legacy@example.test', password: 'L'.repeat(72) + 'another' })).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    pool.query = originalQuery;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test('room creation rejects overlong and malformed meeting passwords before hashing', async () => {
  const originalQuery = pool.query;
  pool.query = (async () => { throw new Error('Invalid password reached the database'); }) as typeof pool.query;
  const app = express();
  app.use(express.json());
  app.use('/api/rooms', (req, _res, next) => { Object.assign(req, { userId: '1' }); next(); }, roomRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    const url = `http://127.0.0.1:${address.port}/api/rooms`;
    for (const password of ['a'.repeat(73), '🔒'.repeat(19), { bad: true }]) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Meeting', password }),
      });
      assert.equal(response.status, 400);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    pool.query = originalQuery;
  }
});

test('new meeting password hash rejects a suffix after byte 72', async () => {
  const originalQuery = pool.query;
  const livekitModule = require('../services/livekit') as { createLiveKitRoom: (roomId: string) => Promise<unknown> };
  const originalCreateRoom = livekitModule.createLiveKitRoom;
  let storedHash = '';
  pool.query = (async (sql: string, params: unknown[] = []) => {
    if (sql.includes('INSERT INTO rooms')) {
      storedHash = String(params[4]);
      return { rows: [{ id: params[0], title: params[1], description: params[2], creator_id: params[3], created_at: new Date(), ended_at: null }], rowCount: 1 };
    }
    throw new Error(`Unexpected query: ${sql}`);
  }) as typeof pool.query;
  livekitModule.createLiveKitRoom = async () => ({});

  const app = express();
  app.use(express.json());
  app.use('/api/rooms', (req, _res, next) => { Object.assign(req, { userId: '1' }); next(); }, roomRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    const password = 'M'.repeat(72);
    const response = await fetch(`http://127.0.0.1:${address.port}/api/rooms`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Meeting', password }),
    });
    assert.equal(response.status, 201);
    assert.equal(await verifyStoredPassword(password, storedHash), true);
    assert.equal(await verifyStoredPassword(password + 'extra', storedHash), false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    livekitModule.createLiveKitRoom = originalCreateRoom;
    pool.query = originalQuery;
  }
});
