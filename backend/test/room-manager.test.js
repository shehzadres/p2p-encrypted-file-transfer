import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from '../src/signaling/RoomManager.js';
import { SIGNALING_EVENTS } from '../shared/constants.js';

function socket() {
  return {
    readyState: 1,
    messages: [],
    send(message) { this.messages.push(JSON.parse(message)); },
  };
}

test('creates rooms with configured limits and expiry', () => {
  const rooms = new RoomManager();
  const room = rooms.createRoom({ maxPeers: 3, expiryTier: 'week', expiryMs: 7 * 86400000 });
  assert.match(room.id, /^[A-Za-z0-9_-]{1,32}$/);
  assert.equal(room.maxPeers, 3);
  assert.equal(room.expiryTier, 'week');
  assert.equal(rooms.stats().totalRooms, 1);
});

test('enforces peer limits and promotes a new host when the host leaves', () => {
  const rooms = new RoomManager();
  const room = rooms.createRoom({ maxPeers: 2 });
  assert.equal(rooms.joinRoom(room.id, 'host', socket()).isHost, true);
  assert.equal(rooms.joinRoom(room.id, 'recipient', socket()).isHost, false);
  assert.equal(rooms.joinRoom(room.id, 'overflow', socket()).error, 'ROOM_FULL');
  rooms.leaveRoom(room.id, 'host');
  assert.equal(room.hostId, 'recipient');
  assert.equal(room.peers.size, 1);
});

test('destroys empty rooms and rejects missing rooms', () => {
  const rooms = new RoomManager();
  const room = rooms.createRoom();
  rooms.joinRoom(room.id, 'only-peer', socket());
  rooms.leaveRoom(room.id, 'only-peer');
  assert.equal(rooms.getRoom(room.id), null);
  assert.equal(rooms.joinRoom(room.id, 'new-peer', socket()).error, 'ROOM_NOT_FOUND');
});

test('self-destruct rooms notify peers and become unavailable after completion', async () => {
  const rooms = new RoomManager();
  const room = rooms.createRoom({ selfDestruct: true, maxPeers: 2 });
  const host = socket();
  const recipient = socket();
  rooms.joinRoom(room.id, 'host', host);
  rooms.joinRoom(room.id, 'recipient', recipient);
  rooms.markTransferDone(room.id);
  assert.equal(room.transferDone, true);
  assert.equal(host.messages.some((m) => m.event === SIGNALING_EVENTS.ROOM_EXPIRED), true);
  assert.equal(recipient.messages.some((m) => m.event === SIGNALING_EVENTS.ROOM_EXPIRED), true);
  assert.equal(rooms.joinRoom(room.id, 'late-peer', socket()).error, 'ROOM_EXPIRED');
  await new Promise((resolve) => setTimeout(resolve, 2100));
  assert.equal(rooms.getRoom(room.id), null);
});

test('regular rooms are not marked as self-destructed', () => {
  const rooms = new RoomManager();
  const room = rooms.createRoom({ selfDestruct: false });
  rooms.markTransferDone(room.id);
  assert.equal(room.transferDone, false);
  assert.equal(rooms.getRoom(room.id), room);
});
