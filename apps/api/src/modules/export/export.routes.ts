import type { FastifyInstance } from "fastify";
import { ExportService } from "./export.service";

export const exportUserDataRouteSchema = {
  tags: ["Export"],
  summary: "Export all user data as JSON",
  description:
    "Portable backup of the user's custom exercises, variants, templates, routines, " +
    "favorites and sessions. Catalog exercises are excluded.",
  security: [{ bearerAuth: [] }],
} as const;

export async function exportRoutes(app: FastifyInstance): Promise<void> {
  const service = new ExportService(app);

  app.get(
    "/export",
    { preValidation: [app.authenticate], schema: exportUserDataRouteSchema },
    async (request, reply) => {
      return reply.send(await service.exportUser(request.user.sub));
    }
  );
}
