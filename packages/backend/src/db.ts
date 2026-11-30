import { Pool } from 'pg';
import { Redis } from 'ioredis';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgresql://tessera:tessera_lab_pw@postgres:5432/tessera_lab';
const redisUrl = process.env.REDIS_URL ?? 'redis://redis:6379';

export const pool = new Pool({
  connectionString: databaseUrl,
  max: 20,
});

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  lazyConnect: false,
});

export function createRedisSubscriber(): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    lazyConnect: false,
  });
}
