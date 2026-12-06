import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { mkdir } from "node:fs/promises";
import { env } from "../config/env";

/**
 * Serves catalog images and GIFs from the media volume.
 * Files are immutable for a given path (the dataset media ids never change),
 * so they can be cached aggressively by clients and proxies.
 */
export async function registerMedia(app: FastifyInstance): Promise<void> {
  await mkdir(env.MEDIA_DIR, { recursive: true });

  await app.register(fastifyStatic, {
    root: env.MEDIA_DIR,
    prefix: "/media/",
    index: false,
    cacheControl: true,
    maxAge: env.MEDIA_CACHE_MAX_AGE,
    immutable: true,
    setHeaders(response) {
      response.setHeader("X-Content-Type-Options", "nosniff");
    },
  });
}
