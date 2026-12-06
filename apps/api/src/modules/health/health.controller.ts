import type { FastifyRequest, FastifyReply } from "fastify";

export async function healthController(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.server.db.command({ ping: 1 });
    // A deployed API with an empty catalog cannot serve the app: degrade the
    // status so monitoring and the settings screen can surface the alert.
    const catalogExercises = await request.server.db
      .collection("exercises")
      .countDocuments({ ownerId: null, deletedAt: null });

    return reply.send({
      status: catalogExercises > 0 ? "ok" : "degraded",
      database: "connected",
      catalogExercises,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    request.log.error({ err: error }, "Health check failed");
    return reply.status(503).send({
      status: "error",
      database: "unreachable",
      catalogExercises: 0,
      timestamp: new Date().toISOString(),
    });
  }
}
