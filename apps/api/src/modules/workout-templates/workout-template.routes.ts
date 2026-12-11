import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { env } from "../../config/env";
import { AppError } from "../../lib/errors/AppError";
import { WorkoutTemplateService } from "./workout-template.service";
import {
  createWorkoutTemplateRouteSchema,
  getWorkoutTemplateRouteSchema,
  listWorkoutTemplatesRouteSchema,
} from "./workout-template.schema";

const ListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

/**
 * A dedicated limit per API token keeps one misbehaving client from spending
 * the whole IP budget of the machine that hosts it. JWT requests keep the
 * global limit only.
 */
const tokenRateLimit = {
  max: env.API_TOKEN_RATE_LIMIT_MAX,
  timeWindow: env.API_TOKEN_RATE_LIMIT_WINDOW,
  keyGenerator: (request: FastifyRequest) =>
    request.apiToken ? `api-token:${request.apiToken.id}` : request.ip,
};

export async function workoutTemplateRoutes(app: FastifyInstance): Promise<void> {
  const service = new WorkoutTemplateService(app);
  await service.ensureIndexes();

  app.post(
    "/workout-templates",
    {
      preValidation: [app.authenticateAny],
      schema: createWorkoutTemplateRouteSchema,
      // Let the service's Zod validation answer every malformed payload with
      // the same 422 + field paths, instead of Ajv's generic 400.
      attachValidation: true,
      config: { rateLimit: tokenRateLimit },
    },
    async (request, reply) => {
      app.requireScope(request, "workouts:create");
      return reply.status(201).send(await service.create(request.user.sub, request.body));
    }
  );

  app.get(
    "/workout-templates",
    {
      preValidation: [app.authenticateAny],
      schema: listWorkoutTemplatesRouteSchema,
      config: { rateLimit: tokenRateLimit },
    },
    async (request, reply) => {
      app.requireScope(request, "workouts:read");
      const parsed = ListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        throw AppError.validation("Pagination invalide", parsed.error.issues);
      }
      return reply.send(await service.list(request.user.sub, parsed.data.page, parsed.data.limit));
    }
  );

  app.get(
    "/workout-templates/:id",
    {
      preValidation: [app.authenticateAny],
      schema: getWorkoutTemplateRouteSchema,
      config: { rateLimit: tokenRateLimit },
    },
    async (request, reply) => {
      app.requireScope(request, "workouts:read");
      const { id } = request.params as { id: string };
      return reply.send(await service.get(request.user.sub, id));
    }
  );
}
