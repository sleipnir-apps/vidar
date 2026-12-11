import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  CustomExerciseInputSchema,
  ExerciseFiltersSchema,
  UpdateCustomExerciseInputSchema,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import {
  createCustomExerciseRouteSchema,
  deleteCustomExerciseRouteSchema,
  exerciseFilterValuesRouteSchema,
  exerciseParamsSchema,
  listExercisesRouteSchema,
  similarExercisesRouteSchema,
  updateCustomExerciseRouteSchema,
} from "./exercise.schema";
import { ExerciseService } from "./exercise.service";

const SimilarLimitSchema = z.coerce.number().int().min(1).max(20).default(10);

export async function exerciseRoutes(app: FastifyInstance): Promise<void> {
  const service = new ExerciseService(app);
  await service.ensureIndexes();

  app.get(
    "/exercises",
    { preValidation: [app.authenticateAny], schema: listExercisesRouteSchema },
    async (request, reply) => {
      app.requireScope(request, "exercises:read");
      const parsed = ExerciseFiltersSchema.safeParse(request.query);
      if (!parsed.success) {
        throw AppError.validation("Filtres invalides", parsed.error.issues);
      }
      return reply.send(await service.list(request.user.sub, parsed.data));
    }
  );

  app.get(
    "/exercises/filters",
    { preValidation: [app.authenticateAny], schema: exerciseFilterValuesRouteSchema },
    async (request, reply) => {
      app.requireScope(request, "exercises:read");
      return reply.send(await service.filterValues(request.user.sub));
    }
  );

  app.get(
    "/exercises/:id",
    { preValidation: [app.authenticateAny], schema: exerciseParamsSchema },
    async (request, reply) => {
      app.requireScope(request, "exercises:read");
      const { id } = request.params as { id: string };
      return reply.send(await service.get(request.user.sub, id));
    }
  );

  app.post(
    "/exercises",
    { preValidation: [app.authenticate], schema: createCustomExerciseRouteSchema },
    async (request, reply) => {
      const parsed = CustomExerciseInputSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.validation("Données invalides", parsed.error.issues);
      }
      const exercise = await service.createCustom(request.user.sub, parsed.data);
      return reply.status(201).send(exercise);
    }
  );

  app.patch(
    "/exercises/:id",
    { preValidation: [app.authenticate], schema: updateCustomExerciseRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = UpdateCustomExerciseInputSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.validation("Données invalides", parsed.error.issues);
      }
      return reply.send(await service.updateCustom(request.user.sub, id, parsed.data));
    }
  );

  app.delete(
    "/exercises/:id",
    { preValidation: [app.authenticate], schema: deleteCustomExerciseRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      await service.deleteCustom(request.user.sub, id);
      return reply.status(204).send();
    }
  );

  app.get(
    "/exercises/:id/similar",
    { preValidation: [app.authenticateAny], schema: similarExercisesRouteSchema },
    async (request, reply) => {
      app.requireScope(request, "exercises:read");
      const { id } = request.params as { id: string };
      const parsed = SimilarLimitSchema.safeParse(
        (request.query as { limit?: unknown } | undefined)?.limit ?? 10
      );
      if (!parsed.success) {
        throw AppError.validation("Filtres invalides", parsed.error.issues);
      }
      return reply.send({ data: await service.similar(request.user.sub, id, parsed.data) });
    }
  );
}
