import { Router } from 'express';
import crypto from 'crypto';
import { config } from '../config/index.js';
import { ROOM_CONFIG } from '../shared/constants.js';

const EXPIRY_PRESETS = {
  hour:  60 * 60 * 1000,
  day:   24 * 60 * 60 * 1000,
  week:  7  * 24 * 60 * 60 * 1000,
  never: 0,
};

const VALID_EXPIRY_TIERS = new Set(Object.keys(EXPIRY_PRESETS));

// nanoid default alphabet: A-Za-z0-9_-
const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

// ── ICE config builder ─────────────────────────────────────────────────────

/**
 * Build RTCConfiguration iceServers array.
 * If TURN is configured, includes TURN with either:
 *   - Static credentials (TURN_USERNAME + TURN_CREDENTIAL), or
 *   - HMAC time-limited credentials (TURN_SECRET, coturn compatible)
 *
 * Always includes public STUN servers as fallback.
 */
let cloudflareIceCache = null;

async function buildIceServers(turnConfig = config.turn, fetchImpl = fetch) {
  if (turnConfig.cloudflareKeyId && turnConfig.cloudflareApiToken) {
    if (cloudflareIceCache && cloudflareIceCache.expiresAt > Date.now() + 60_000) {
      return cloudflareIceCache.iceServers;
    }

    const ttl = Math.min(172_800, Math.max(3_600, Number(turnConfig.ttlSeconds) || 43_200));
    const response = await fetchImpl(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnConfig.cloudflareKeyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${turnConfig.cloudflareApiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl }),
        signal: AbortSignal.timeout(8_000),
      },
    );

    if (!response.ok) throw new Error(`Cloudflare TURN credential request failed (${response.status})`);
    const payload = await response.json();
    const iceServers = payload?.iceServers;
    if (!Array.isArray(iceServers) || !iceServers.some((server) =>
      (Array.isArray(server.urls) ? server.urls : [server.urls]).some((url) => String(url).startsWith('turn'))
    )) {
      throw new Error('Cloudflare returned no usable TURN servers');
    }

    cloudflareIceCache = { iceServers, expiresAt: Date.now() + Math.min(ttl * 1000 - 60_000, 10 * 60_000) };
    return iceServers;
  }

  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const { url, username, credential, secret, ttlSeconds } = turnConfig;
  if (!url) return servers;

  if (secret) {
    const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
    const turnUser = `${expiry}:nexus`;
    const hmac = crypto.createHmac('sha1', secret);
    hmac.update(turnUser);
    const turnCred = hmac.digest('base64');
    servers.push({ urls: url, username: turnUser, credential: turnCred });
    if (url.startsWith('turn:')) servers.push({ urls: url.replace(/^turn:/, 'turns:'), username: turnUser, credential: turnCred });
  } else if (username && credential) {
    servers.push({ urls: url, username, credential });
    if (url.startsWith('turn:')) servers.push({ urls: url.replace(/^turn:/, 'turns:'), username, credential });
  }

  return servers;
}

// ── Input validation helpers ────────────────────────────────────────────────

function isValidRoomId(id) {
  return typeof id === 'string' && ROOM_ID_PATTERN.test(id);
}

function sanitizeCreateRoomBody(body) {
  const selfDestruct = body?.selfDestruct === true;

  const expiryTier = VALID_EXPIRY_TIERS.has(body?.expiryTier)
    ? body.expiryTier
    : 'day';

  // maxPeers must be a finite integer within [2, ROOM_CONFIG.MAX_PEERS_PER_ROOM].
  // Anything else (including malicious huge numbers, NaN, strings) falls back
  // to the default. RoomManager also clamps server-side as defense-in-depth.
  const rawMaxPeers = Number(body?.maxPeers);
  const maxPeers = Number.isInteger(rawMaxPeers) && rawMaxPeers >= 2
    ? Math.min(rawMaxPeers, ROOM_CONFIG.MAX_PEERS_PER_ROOM)
    : 10;

  return { selfDestruct, expiryTier, maxPeers };
}

export function createRoutes(rooms, { turnConfig = config.turn, fetchImpl = fetch } = {}) {
  const router = Router();

  // ── Health ──────────────────────────────────────────────────────────────
  router.get('/health', (_req, res) => {
    res.json({
      status:    'ok',
      timestamp: new Date().toISOString(),
      turn:      Boolean(
        (turnConfig.cloudflareKeyId && turnConfig.cloudflareApiToken) ||
        (turnConfig.url && (turnConfig.secret || (turnConfig.username && turnConfig.credential)))
      ),
      ...rooms.stats(),
    });
  });

  // ── ICE config (served to clients so credentials never ship in frontend) ──
  router.get('/ice-config', async (_req, res) => {
    try {
      const iceServers = await buildIceServers(turnConfig, fetchImpl);
      const hasTurn = iceServers.some((server) =>
        (Array.isArray(server.urls) ? server.urls : [server.urls]).some((url) => String(url).startsWith('turn'))
      );
      res.set('Cache-Control', 'no-store');
      const hasExpiringTurn = Boolean(turnConfig.cloudflareKeyId || turnConfig.secret);
      res.json({ iceServers, hasTurn, expiresIn: hasTurn && hasExpiringTurn ? turnConfig.ttlSeconds : null });
    } catch {
      res.status(502).json({ error: 'TURN credentials are temporarily unavailable' });
    }
  });

  // ── Rooms ───────────────────────────────────────────────────────────────
  router.post('/rooms', (req, res) => {
    const { selfDestruct, expiryTier, maxPeers } = sanitizeCreateRoomBody(req.body);

    const resolvedMaxPeers = selfDestruct ? 2 : maxPeers;
    const expiryMs = selfDestruct
      ? EXPIRY_PRESETS.hour
      : EXPIRY_PRESETS[expiryTier];

    const room = rooms.createRoom({
      selfDestruct,
      expiryMs,
      maxPeers:   resolvedMaxPeers,
      expiryTier: selfDestruct ? 'hour' : expiryTier,
    });

    res.status(201).json({
      roomId:       room.id,
      hostToken:    room.hostToken,
      selfDestruct: room.selfDestruct,
      maxPeers:     room.maxPeers,
      expiryTier:   room.expiryTier,
      expiresAt:    room.expiresAt,
      createdAt:    room.createdAt,
    });
  });

  router.get('/rooms/:roomId', (req, res) => {
    if (!isValidRoomId(req.params.roomId)) {
      return res.status(400).json({ error: 'Invalid room ID' });
    }
    const room = rooms.getRoom(req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json({
      roomId:       room.id,
      peerCount:    room.peers.size,
      maxPeers:     room.maxPeers,
      selfDestruct: room.selfDestruct,
      transferDone: room.transferDone,
      expiryTier:   room.expiryTier,
      expiresAt:    room.expiresAt,
      createdAt:    room.createdAt,
    });
  });

  router.post('/rooms/:roomId/done', (req, res) => {
    if (!isValidRoomId(req.params.roomId)) {
      return res.status(400).json({ error: 'Invalid room ID' });
    }
    const room = rooms.getRoom(req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const providedToken = req.get('x-room-host-token') ?? '';
    const expectedToken = room.hostToken ?? '';
    const provided = Buffer.from(providedToken);
    const expected = Buffer.from(expectedToken);
    if (!provided.length || provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
      return res.status(403).json({ error: 'Only the room creator can complete this transfer' });
    }
    rooms.markTransferDone(req.params.roomId);
    res.json({ ok: true });
  });

  return router;
}
