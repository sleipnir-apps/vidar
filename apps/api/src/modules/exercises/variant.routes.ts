import type { FastifyInstance } from "fastify";
import {
  CreateExerciseVariantInputSchema,
  UpdateExerciseVariantInputSchema,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import {
  createVariantRouteSchema,
  deleteVariantRouteSchema,
  listVariantsRouteSchema,
  updateVariantRouteSchema,
} from "./exercise.schema";
import { VariantService } from "./variant.service";

export async function variantRoutes(app: FastifyInstance): Promise<void> {
  const service = new VariantService(app);
  await service.ensureIndexes();

  app.get(
    "/exercises/:id/variants",
    { preValidation: [app.authenticate], schema: listVariantsRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      return reply.send({ data: await service.list(request.user.sub, id) });
    }
  );

  app.post(
    "/exercises/:id/variants",
    { preValidation: [app.authenticate], schema: createVariantRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = CreateExerciseVariantInputSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.validation("Données invalides", parsed.error.issues);
      }
      const variant = await service.create(request.user.sub, id, parsed.data);
      return reply.status(201).send(variant);
    }
  );

  app.patch(
    "/variants/:id",
    { preValidation: [app.authenticate], schema: updateVariantRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = UpdateExerciseVariantInputSchema.safeParse(request.body);
      if (!parsed.success) {
        throw AppError.validation("Données invalides", parsed.error.issues);
      }
      return reply.send(await service.update(request.user.sub, id, parsed.data));
    }
  );

  app.delete(
    "/variants/:id",
    { preValidation: [app.authenticate], schema: deleteVariantRouteSchema },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      await service.delete(request.user.sub, id);
      return reply.status(204).send();
    }
  );
}
