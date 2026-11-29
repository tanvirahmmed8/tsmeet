import assert from 'node:assert/strict';
import test from 'node:test';
import { RoomManager } from '../services/roomManager';

test('host spotlight stores the selected participant and layout', () => {
  const rooms = new RoomManager();
  rooms.addUserToRoom('room-1', 'host-1', 'socket-host', { name: 'Host' });
  rooms.addUserToRoom('room-1', 'guest-1', 'socket-guest', { name: 'Guest' });

  const spotlight = rooms.setHostSpotlight('room-1', 'socket-guest', 'sidebar', 'host-1');

  assert.deepEqual(spotlight, {
    participantSocketId: 'socket-guest',
    participantUserId: 'guest-1',
    layout: 'sidebar',
    hostUserId: 'host-1',
  });
  assert.deepEqual(rooms.getHostSpotlight('room-1'), spotlight);
});

test('spotlight cannot target a hidden participant and clears when the target leaves', () => {
  const rooms = new RoomManager();
  rooms.addUserToRoom('room-2', 'host-2', 'socket-host', { name: 'Host' });
  rooms.addUserToRoom('room-2', 'recorder-2', 'socket-recorder', { name: 'Recorder' }, { hidden: true, role: 'recorder' });
  rooms.addUserToRoom('room-2', 'guest-2', 'socket-guest', { name: 'Guest' });

  assert.equal(rooms.setHostSpotlight('room-2', 'socket-recorder', 'spotlight', 'host-2'), null);
  assert.ok(rooms.setHostSpotlight('room-2', 'socket-guest', 'spotlight', 'host-2'));
  assert.equal(rooms.clearHostSpotlightForParticipant('room-2', 'socket-guest'), true);
  assert.equal(rooms.getHostSpotlight('room-2'), null);
});
