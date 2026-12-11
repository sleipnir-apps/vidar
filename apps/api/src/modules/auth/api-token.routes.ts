import type { FastifyInstance } from "fastify";
import { CreateApiTokenInputSchema } from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import { ApiTokenService } from "./api-token.service";
import {
  createApiTokenRouteSchema,
  listApiTokensRouteSchema,
  revokeApiTokenRouteSchema,
} from "./api-token.schema";

/**
 * Token management. Deliberately JWT-only (`app.authenticate`): a long-lived
 * API token must never be able to mint another one.
 */
export async function apiTokenRoutes(app: FastifyInstance): Promise<void> {
  const service = new ApiTokenService(app);

  app.post(
    "/auth/api-tokens",
    { preValidation: [app.authenticate], schema: createApiTokenRouteSchema },
    async (request, reply) => {
      const parsed = CreateApiTokenInputSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.validation("Données invalides", parsed.error.issues);
      }
      return reply.status(201).send(await service.create(request.user.sub, parsed.data));
    }
  );

  app.get(
    "/auth/api-tokens",
    { preValidation: [app.authenticate], schema: listApiTokensRouteSchema },
    async (request, reply) => {
      return reply.send(await service.list(request.user.sub));
    }
  );

  app.delete(
    "/auth/api-tokens/:id",
    { preValidation: [app.authenticate], schema: revokeApiTokenRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      await service.revoke(request.user.sub, id);
      return reply.status(204).send();
    }
  );
}
