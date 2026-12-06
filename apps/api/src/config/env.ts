import { resolve } from "node:path";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default("0.0.0.0"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  MONGO_URL: z.string().url(),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:8081,http://localhost:19006")
    .transform((val) => val.split(",").map((s) => s.trim())),
  CORS_CREDENTIALS: z
    .string()
    .default("true")
    .transform((val) => val === "true"),
  RATE_LIMIT_MAX: z.coerce.number().default(100),
  RATE_LIMIT_WINDOW: z.string().default("1 minute"),
  JWT_SECRET: z.string().min(32).default("changeme_changeme_changeme_changeme"),
  JWT_ACCESS_EXPIRES: z.string().default("5m"),
  JWT_REFRESH_SECRET: z.string().min(32).default("changeme_refresh_refresh_refresh_32chars"),
  JWT_REFRESH_EXPIRES: z.string().default("90d"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  /** Source dataset (JSON + images/ + videos/). Copied to MEDIA_DIR at import. */
  DATASET_DIR: z.string().default(resolve(import.meta.dir, "../../dataset")),
  /** Target media volume served under /media/. Kept outside the source tree. */
  MEDIA_DIR: z.string().default(resolve(import.meta.dir, "../../.media")),
  MEDIA_CACHE_MAX_AGE: z.string().default("365d"),
  /** Server-side sync audit trail retention. */
  SYNC_LOG_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Fastify request body limit; sync batches carry full sessions. */
  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(4_000_000),
});

export const env = envSchema.parse(process.env);
export type Env = z.infer<typeof envSchema>;
