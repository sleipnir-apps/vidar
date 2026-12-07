import { MongoClient } from "mongodb";
import type { SessionStatus } from "@template/contracts";
import { env } from "../config/env";
import type { SyncDocument } from "../modules/sync/sync.repository";

const SEED_ID_PREFIX = "seed-dev-";
const SEED_NOTE = "[SEED-DEV] Séance fictive — supprimable.";
const NAMES = ["Haut du corps", "Bas du corps", "Push", "Pull", "Full body", "Jambes + gainage"];

/**
 * Fictional sessions spread over the last six months, so the calendar and the
 * history have something to show locally. Safe to re-run: previous seed rows
 * are removed first, and only ids prefixed `seed-dev-` are touched.
 *
 * Usage: `bun run seed:dev [email]` (defaults to the oldest user account).
 */
async function seedDevSessions(): Promise<void> {
  if (env.NODE_ENV === "production") {
    throw new Error("Development seeds cannot run in production.");
  }

  const client = new MongoClient(env.MONGO_URL);
  try {
    await client.connect();
    const db = client.db();
    const users = db.collection("users");

    const email = process.argv[2];
    const user = email
      ? await users.findOne({ email })
      : await users.find().sort({ createdAt: 1 }).limit(1).next();
    if (!user) {
      throw new Error(
        "No user account found. Register in the app (or pass an email: bun run seed:dev <email>)."
      );
    }
    const userId = user._id.toString();

    const sessions = db.collection<SyncDocument>("sessions");
    const removed = await sessions.deleteMany({
      userId,
      _id: { $regex: `^${SEED_ID_PREFIX}` },
    });

    const now = new Date();
    const documents: SyncDocument[] = [];
    for (let monthsAgo = 5; monthsAgo >= 0; monthsAgo -= 1) {
      for (const [index, day] of [4, 12, 22].entries()) {
        const startedAt = new Date(
          now.getFullYear(),
          now.getMonth() - monthsAgo,
          day,
          18 + (index % 2),
          30,
          0,
          0
        );
        if (startedAt > now) continue;
        const endedAt = new Date(startedAt.getTime() + (38 + index * 7) * 60 * 1000);
        const status: SessionStatus = index === 1 ? "ended_early" : "completed";
        const name = NAMES[(monthsAgo * 3 + index) % NAMES.length];

        documents.push({
          _id: `${SEED_ID_PREFIX}${startedAt.getTime()}-${index}`,
          userId,
          templateId: null,
          loopId: null,
          loopEntryId: null,
          status,
          startedAt,
          endedAt,
          countedInLoop: false,
          snapshot: { templateId: null, name, note: null, blocks: [] },
          performed: [],
          notes: SEED_NOTE,
          restEndsAt: null,
          createdAt: startedAt,
          updatedAt: endedAt,
          deletedAt: null,
          serverUpdatedAt: now,
          schemaVersion: 1,
        });
      }
    }

    if (documents.length > 0) {
      await sessions.insertMany(documents);
    }
    console.info(
      `Seeded ${documents.length} fictional sessions for ${userId} (removed ${removed.deletedCount} previous).`
    );
    console.info("Open the app and run a sync to pull them.");
  } finally {
    await client.close();
  }
}

try {
  await seedDevSessions();
} catch (error: unknown) {
  console.error("Development session seed failed.", error);
  process.exitCode = 1;
}
