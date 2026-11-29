import assert from 'node:assert/strict';
import test from 'node:test';
import { RecordingSessionManager } from '../services/recordingSessionManager';

test('recording sessions are idempotent and only allow valid lifecycle transitions', () => {
  const manager = new RecordingSessionManager();
  const first = manager.createSession('room-1', 'owner-1', 'owner-1');
  const duplicate = manager.createSession('room-1', 'owner-1', 'owner-1');

  assert.equal(duplicate.id, first.id);
  assert.equal(first.status, 'awaiting_recorder');
  assert.equal(manager.canPause(first.id), false);
  assert.equal(manager.canResume(first.id), false);
  assert.equal(manager.canStop(first.id), false);

  manager.claimSession(first.id, 'livekit-egress', 'egress-1');
  assert.equal(first.status, 'recording');
  assert.equal(manager.canPause(first.id), true);
  assert.equal(manager.pauseSession(first.id)?.status, 'paused');
  assert.equal(manager.pauseSession(first.id), null);
  assert.equal(manager.canResume(first.id), true);
  assert.equal(manager.resumeSession(first.id)?.status, 'recording');
  assert.equal(manager.resumeSession(first.id), null);
  assert.equal(manager.completeSession(first.id)?.status, 'completed');
  assert.equal(manager.getActiveSessionForRoom('room-1'), null);
});

test('failed sessions are removed from the active room index', () => {
  const manager = new RecordingSessionManager();
  const session = manager.createSession('room-2', 'owner-2', 'owner-2');

  manager.failSession(session.id, 'egress unavailable');

  assert.equal(session.status, 'failed');
  assert.equal(session.failureReason, 'egress unavailable');
  assert.equal(manager.getActiveSessionForRoom('room-2'), null);
});
