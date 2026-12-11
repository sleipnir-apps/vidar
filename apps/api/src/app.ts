import Fastify, { type FastifyInstance } from "fastify";
import { env } from "./config/env";
import { API_PREFIX } from "./config/api-prefix";
import { registerCors } from "./plugins/cors";
import { registerErrorHandler } from "./plugins/error-handler";
import { registerMongoDB } from "./plugins/mongodb";
import { registerMedia } from "./plugins/media";
import { registerRateLimit } from "./plugins/rate-limit";
import { registerSwagger } from "./plugins/swagger";
import { healthRoutes, rootHealthRoutes } from "./modules/health/health.route";
import { registerAuth } from "./plugins/auth";
import { authRoutes } from "./modules/auth/auth.routes";
import { apiTokenRoutes } from "./modules/auth/api-token.routes";
import { adminRoutes } from "./modules/admin/admin.routes";
import { exerciseRoutes } from "./modules/exercises/exercise.routes";
import { variantRoutes } from "./modules/exercises/variant.routes";
import { syncRoutes } from "./modules/sync/sync.routes";
import { exportRoutes } from "./modules/export/export.routes";
import { workoutTemplateRoutes } from "./modules/workout-templates/workout-template.routes";
import { loopRoutes } from "./modules/loops/loop.routes";

export async function buildApp() {
  const app = Fastify({
    bodyLimit: env.BODY_LIMIT_BYTES,
    logger: {
      level: env.LOG_LEVEL,
      ...(env.NODE_ENV === "development" && {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
    },
    genReqId: () => crypto.randomUUID(),
    // fastify reuses route schemas for both validation (AJV) and OpenAPI docs.
    // AJV strict mode rejects OpenAPI-only keywords like `example`/`description`,
    // so relax the schema-strictness check to keep examples in the Swagger UI.
    ajv: { customOptions: { strictSchema: false } },
  });

  // Plugins
  await registerCors(app);
  await registerRateLimit(app);
  await registerSwagger(app);
  await registerMongoDB(app);
  await registerAuth(app);

  // Error handler (après les plugins)
  registerErrorHandler(app);

  // Routes — every module lives under the same /api/v1 prefix; the mobile
  // EXPO_PUBLIC_API_URL points at `<host>:<port>/api/v1`.
  await app.register(
    async (api: FastifyInstance) => {
      await api.register(healthRoutes);
      await api.register(authRoutes);
      await api.register(apiTokenRoutes);
      await api.register(adminRoutes);
      await api.register(exerciseRoutes);
      await api.register(variantRoutes);
      await api.register(syncRoutes);
      await api.register(exportRoutes);
      await api.register(workoutTemplateRoutes);
      await api.register(loopRoutes);
      await api.register(registerMedia);
    },
    { prefix: API_PREFIX }
  );

  // Liveness probe at the origin root (uptime monitoring hits GET /health).
  await rootHealthRoutes(app);

  return app;
}
