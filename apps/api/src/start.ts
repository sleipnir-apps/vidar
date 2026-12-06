import { MongoClient } from "mongodb";
import { env } from "./config/env";
import { buildApp } from "./app";
import { runMigrations } from "./migrations/migration-runner";
import { importCatalog } from "./modules/catalog/catalog.importer";

/**
 * Production entry point: apply migrations, import the catalog, then listen.
 * The import is idempotent, so every container start converges on the dataset.
 */
const app = await buildApp();

try {
  await runMigrations();

  const client = new MongoClient(env.MONGO_URL);
  try {
    await client.connect();
    const result = await importCatalog(client.db(), {
      logger: {
        info: (message) => app.log.info(message),
        warn: (message) => app.log.warn(message),
      },
    });
    app.log.info(result, "Catalog import complete");
  } finally {
    await client.close();
  }

  await app.listen({ port: env.PORT, host: env.HOST });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
