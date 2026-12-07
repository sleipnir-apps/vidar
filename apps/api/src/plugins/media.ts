import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { mkdir } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { env } from "../config/env";
import { mediaFileRouteSchema } from "./media.schema";

/**
 * Serves catalog images and GIFs from the media volume.
 * Files are immutable for a given path (the dataset media ids never change),
 * so they can be cached aggressively by clients and proxies. Access requires
 * the same bearer token as the rest of the API.
 */
export async function registerMedia(app: FastifyInstance): Promise<void> {
  await mkdir(env.MEDIA_DIR, { recursive: true });

  // `serve: false` keeps @fastify/static from registering its own hidden
  // wildcard route; we register a documented one below.
  await app.register(fastifyStatic, {
    root: env.MEDIA_DIR,
    prefix: "/media/",
    serve: false,
    index: false,
    cacheControl: true,
    maxAge: env.MEDIA_CACHE_MAX_AGE,
    immutable: true,
    etag: true,
  });

  app.get(
    "/media/*",
    {
      preValidation: [app.authenticate],
      schema: mediaFileRouteSchema,
      // A single list screen can request dozens of immutable thumbnails at
      // once; the global API budget must not throttle them.
      config: { rateLimit: { max: 1200, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const relativePath = (request.params as { "*": string })["*"] ?? "";
      const target = resolve(env.MEDIA_DIR, relativePath);
      if (!isInside(resolve(env.MEDIA_DIR), target) || relativePath.length === 0) {
        return reply.callNotFound();
      }

      return reply
        .header("X-Content-Type-Options", "nosniff")
        .sendFile(relativePath, env.MEDIA_DIR, {
          cacheControl: true,
          maxAge: env.MEDIA_CACHE_MAX_AGE,
          immutable: true,
          etag: true,
        });
    }
  );
}

function isInside(root: string, path: string): boolean {
  return path === root || path.startsWith(root + sep);
}
