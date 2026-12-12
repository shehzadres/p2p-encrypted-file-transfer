import 'dotenv/config';

export const config = {
  port:                parseInt(process.env.PORT || '3001', 10),
  nodeEnv:             process.env.NODE_ENV || 'development',
  corsOrigin:          process.env.CORS_ORIGIN || 'http://localhost:5173',
  roomCleanupInterval: parseInt(process.env.ROOM_CLEANUP_INTERVAL_MS || '60000', 10),
  logLevel:            process.env.LOG_LEVEL || 'info',
  isDev:               (process.env.NODE_ENV || 'development') === 'development',
  trustProxyHops:      Number.parseInt(
    process.env.TRUST_PROXY_HOPS ?? ((process.env.NODE_ENV || 'development') === 'production' ? '1' : '0'),
    10,
  ),

  // TURN configuration
  turn: {
    url:                 process.env.TURN_URL        || '',
    username:            process.env.TURN_USERNAME   || '',
    credential:          process.env.TURN_CREDENTIAL || '',
    secret:              process.env.TURN_SECRET     || '',
    ttlSeconds:          parseInt(process.env.TURN_TTL_SECONDS || '43200', 10),
    cloudflareKeyId:     process.env.TURN_KEY_ID     || '',
    cloudflareApiToken:  process.env.TURN_KEY_API_TOKEN || '',
  },
};
