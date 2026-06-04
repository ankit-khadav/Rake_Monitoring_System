import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  DB_HOST:        z.string().default('localhost'),
  DB_USER:        z.string().default('root'),
  DB_PASSWORD:    z.string().default('root'),
  DB_NAME:        z.string().default('rake'),
  DB_PORT:        z.string().default('3306'),
  PORT:           z.string().default('5000'),
  CORS_ORIGIN:    z.string().default('http://localhost:5173'),
  IDLE_SECONDS:   z.string().default('300'),
  STALE_SECONDS:  z.string().default('120'),
  SPEED_IDLE_KMH: z.string().default('1'),
});

const parsed = envSchema.parse(process.env);

export const config = {
  DB_HOST:        parsed.DB_HOST,
  DB_USER:        parsed.DB_USER,
  DB_PASSWORD:    parsed.DB_PASSWORD,
  DB_NAME:        parsed.DB_NAME,
  DB_PORT:        Number(parsed.DB_PORT),
  PORT:           Number(parsed.PORT),
  CORS_ORIGIN:    parsed.CORS_ORIGIN,
  IDLE_SECONDS:   Number(parsed.IDLE_SECONDS),
  STALE_SECONDS:  Number(parsed.STALE_SECONDS),
  SPEED_IDLE_KMH: Number(parsed.SPEED_IDLE_KMH),
};
