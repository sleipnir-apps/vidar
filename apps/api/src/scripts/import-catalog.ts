import { MongoClient } from "mongodb";
import { env } from "../config/env";
import { importCatalog } from "../modules/catalog/catalog.importer";

/** CLI entry point: `bun run db:import-catalog`. Safe to replay. */
async function main(): Promise<void> {
  const client = new MongoClient(env.MONGO_URL);

  try {
    await client.connect();
    const result = await importCatalog(client.db(), {
      logger: {
        info: (message) => console.info(message),
        warn: (message) => console.warn(message),
      },
    });
    console.info(
      `Catalog import (${result.adapter}): ${result.read} read, ${result.inserted} inserted, ` +
        `${result.updated} updated, ${result.unchanged} unchanged, ${result.locked} locked; ` +
        `media ${result.mediaCopied} copied, ${result.mediaSkipped} skipped, ` +
        `${result.mediaMissing} missing.`
    );
  } finally {
    await client.close();
  }
}

try {
  await main();
} catch (error: unknown) {
  console.error("Catalog import failed.", error);
  process.exitCode = 1;
}
