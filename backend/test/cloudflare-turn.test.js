import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createRoutes } from '../src/routes.js';
import { RoomManager } from '../src/signaling/RoomManager.js';

const calls = [];
const turnConfig = {
  url: '', username: '', credential: '', secret: '', ttlSeconds: 43_200,
  cloudflareKeyId: 'test-turn-key-id',
  cloudflareApiToken: 'test-turn-key-secret',
};
const fetchImpl = async (url, options) => {
  calls.push({ url, options });
  return new Response(JSON.stringify({
    iceServers: [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      {
        urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
        username: 'short-lived-user',
        credential: 'short-lived-password',
      },
    ],
  }), { status: 201, headers: { 'content-type': 'application/json' } });
};

const app = express();
app.use('/api', createRoutes(new RoomManager(), { turnConfig, fetchImpl }));
const server = app.listen(0);
const baseUrl = await new Promise((resolve) => {
  server.once('listening', () => resolve(`http://127.0.0.1:${server.address().port}/api`));
});

after(() => new Promise((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

test('Cloudflare TURN returns short-lived ICE credentials without exposing the server key', async () => {
  const health = await fetch(`${baseUrl}/health`).then((response) => response.json());
  assert.equal(health.turn, true);

  const response = await fetch(`${baseUrl}/ice-config`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(body.hasTurn, true);
  assert.ok(body.iceServers.some((server) =>
    (Array.isArray(server.urls) ? server.urls : [server.urls]).some((url) => url.startsWith('turn:'))
  ));
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /test-turn-key-id/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-turn-key-secret');
  assert.deepEqual(JSON.parse(calls[0].options.body), { ttl: 43_200 });
  assert.equal(JSON.stringify(body).includes('test-turn-key-secret'), false);
});
