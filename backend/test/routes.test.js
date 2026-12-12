import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createRoutes } from '../src/routes.js';
import { RoomManager } from '../src/signaling/RoomManager.js';

const rooms = new RoomManager();
const app = express();
app.use(express.json());
app.use('/api', createRoutes(rooms));
app.use((error, _req, res, _next) => {
  res.status(error.status ?? 500).json({ error: error.message });
});
const server = app.listen(0);
const baseUrl = await new Promise((resolve) => {
  server.once('listening', () => resolve(`http://127.0.0.1:${server.address().port}/api`));
});

after(() => new Promise((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

test('health and ICE configuration endpoints return usable responses', async () => {
  const health = await fetch(`${baseUrl}/health`);
  const healthBody = await health.json();
  assert.equal(health.status, 200);
  assert.equal(healthBody.status, 'ok');
  assert.equal(typeof healthBody.turn, 'boolean');

  const ice = await fetch(`${baseUrl}/ice-config`);
  const iceBody = await ice.json();
  assert.equal(ice.status, 200);
  assert.ok(Array.isArray(iceBody.iceServers));
  assert.ok(iceBody.iceServers.some((server) => String(server.urls).startsWith('stun:')));
  assert.equal(iceBody.hasTurn, false);
  assert.equal(iceBody.expiresIn, null);
  assert.equal(ice.headers.get('cache-control'), 'no-store');
  assert.equal(healthBody.turn, iceBody.hasTurn);
});

test('creates and retrieves rooms with validated options', async () => {
  const created = await fetch(`${baseUrl}/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expiryTier: 'week', maxPeers: 4 }),
  });
  const room = await created.json();
  assert.equal(created.status, 201);
  assert.ok(room.roomId);
  assert.equal(room.maxPeers, 4);
  assert.equal(room.expiryTier, 'week');
  assert.equal(room.hostToken, null);

  const retrieved = await fetch(`${baseUrl}/rooms/${room.roomId}`);
  const details = await retrieved.json();
  assert.equal(retrieved.status, 200);
  assert.equal(details.roomId, room.roomId);
  assert.equal(details.selfDestruct, false);
});

test('self-destruct rooms can be completed and report their state', async () => {
  const created = await fetch(`${baseUrl}/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ selfDestruct: true }),
  });
  const room = await created.json();
  assert.equal(room.maxPeers, 2);
  assert.equal(room.expiryTier, 'hour');
  assert.equal(typeof room.hostToken, 'string');
  assert.ok(room.hostToken.length >= 32);

  const unauthorized = await fetch(`${baseUrl}/rooms/${room.roomId}/done`, { method: 'POST' });
  assert.equal(unauthorized.status, 403);

  const wrongToken = await fetch(`${baseUrl}/rooms/${room.roomId}/done`, {
    method: 'POST',
    headers: { 'x-room-host-token': 'not-the-host-token' },
  });
  assert.equal(wrongToken.status, 403);

  const completed = await fetch(`${baseUrl}/rooms/${room.roomId}/done`, {
    method: 'POST',
    headers: { 'x-room-host-token': room.hostToken },
  });
  assert.equal(completed.status, 200);
  const retrieved = await fetch(`${baseUrl}/rooms/${room.roomId}`);
  const details = await retrieved.json();
  assert.equal(details.transferDone, true);
  assert.equal(Object.hasOwn(details, 'hostToken'), false);
});

test('rejects malformed room identifiers and unknown rooms', async () => {
  const invalid = await fetch(`${baseUrl}/rooms/bad%20room`);
  assert.equal(invalid.status, 400);
  const missing = await fetch(`${baseUrl}/rooms/does-not-exist`);
  assert.equal(missing.status, 404);
});

test('rejects malformed JSON with HTTP 400', async () => {
  const response = await fetch(`${baseUrl}/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{invalid',
  });
  assert.equal(response.status, 400);
});
