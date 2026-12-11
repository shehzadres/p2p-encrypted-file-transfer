// Backend-local copy of the shared protocol constants.
// Railway builds from /backend, so files outside that directory are not
// included in the deployed build context.
export const SIGNALING_EVENTS = {
  JOIN_ROOM: 'join-room',
  LEAVE_ROOM: 'leave-room',
  ROOM_CREATED: 'room-created',
  ROOM_JOINED: 'room-joined',
  ROOM_FULL: 'room-full',
  ROOM_NOT_FOUND: 'room-not-found',
  ROOM_EXPIRED: 'room-expired',
  PEER_JOINED: 'peer-joined',
  PEER_LEFT: 'peer-left',
  PEER_COUNT: 'peer-count',
  OFFER: 'offer',
  ANSWER: 'answer',
  ICE_CANDIDATE: 'ice-candidate',
  ROOM_INFO: 'room-info',
  PING: 'ping',
  PONG: 'pong',
  ERROR: 'error',
};

export const SIGNALING_CONFIG = {
  PING_INTERVAL_MS: 25_000,
  PING_TIMEOUT_MS: 10_000,
  RECONNECT_BASE_MS: 1_000,
  RECONNECT_MAX_MS: 30_000,
  RECONNECT_JITTER_MS: 500,
  MAX_MESSAGES_PER_SECOND: 50,
};

export const ROOM_CONFIG = {
  MAX_PEERS_PER_ROOM: 10,
  ROOM_ID_LENGTH: 12,
  ROOM_EXPIRY_MS: 24 * 60 * 60 * 1000,
};
