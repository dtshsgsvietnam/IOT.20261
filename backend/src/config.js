export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  tokenHours: Number(process.env.TOKEN_HOURS || 12),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};

export function requireConfig() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required');
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('Invalid PORT');
  if (!Number.isFinite(config.tokenHours) || config.tokenHours <= 0) throw new Error('Invalid TOKEN_HOURS');
}
