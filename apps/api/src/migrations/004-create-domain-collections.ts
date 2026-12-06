import type { Migration } from "./index";

const COLLECTIONS = [
  "exercises",
  "exercise_variants",
  "workout_templates",
  "routines",
  "exercise_favorites",
  "sessions",
  "sync_log",
] as const;

/**
 * Create the syncable domain collections. Indexes are owned by the feature
 * repositories (`ensureIndexes`) so their definitions stay next to the queries.
 */
export const migration004CreateDomainCollections: Migration = {
  id: "004",
  description: "Create exercise, workout, sync and log collections",

  async up(db): Promise<void> {
    for (const name of COLLECTIONS) {
      const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
      if (!exists) {
        await db.createCollection(name);
      }
    }
  },

  async down(db): Promise<void> {
    for (const name of COLLECTIONS) {
      const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
      if (exists) {
        await db.collection(name).drop();
      }
    }
  },
};
