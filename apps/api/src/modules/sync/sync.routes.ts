import type { FastifyInstance } from "fastify";
import { SyncPushInputSchema, SyncPullQuerySchema } from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import { pullSyncRouteSchema, pushSyncRouteSchema } from "./sync.schema";
import { SyncService } from "./sync.service";

export async function syncRoutes(app: FastifyInstance): Promise<void> {
  const service = new SyncService(app);
  await service.ensureIndexes();

  app.post(
    "/sync/push",
    { preValidation: [app.authenticate], schema: pushSyncRouteSchema },
    async (request, reply) => {
      const parsed = SyncPushInputSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.validation("Opérations invalides", parsed.error.issues);
      }
      return reply.send(await service.push(request.user.sub, parsed.data));
    }
  );

  app.get(
    "/sync/pull",
    { preValidation: [app.authenticate], schema: pullSyncRouteSchema },
    async (request, reply) => {
      const parsed = SyncPullQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        throw AppError.validation("Curseur invalide", parsed.error.issues);
      }
      return reply.send(
        await service.pull(request.user.sub, parsed.data.cursor, parsed.data.limit)
      );
    }
  );
}
