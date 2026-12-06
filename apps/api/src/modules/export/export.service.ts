import type { FastifyInstance } from "fastify";
import type { SyncEntity, UserExport } from "@template/contracts";
import { AuthService } from "../auth/auth.service";
import { toSyncData } from "../sync/sync.mappers";
import { SyncRepository } from "../sync/sync.repository";

const EXPORT_ENTITIES: readonly SyncEntity[] = [
  "exercise",
  "exerciseVariant",
  "workoutTemplate",
  "routine",
  "exerciseFavorite",
  "session",
  "settings",
];

/** Builds the portable JSON backup returned by `GET /export`. */
export class ExportService {
  private readonly repository: SyncRepository;

  constructor(private readonly app: FastifyInstance) {
    this.repository = new SyncRepository(app.db);
  }

  async exportUser(userId: string): Promise<UserExport> {
    const user = await new AuthService(this.app).me(userId);

    const [
      customExercises = [],
      variants = [],
      workoutTemplates = [],
      routines = [],
      favorites = [],
      sessions = [],
      settingsRows = [],
    ] = await Promise.all(
      EXPORT_ENTITIES.map((entity) => this.repository.findAllForUser(entity, userId))
    );

    return {
      exportedAt: new Date().toISOString(),
      schemaVersion: 1,
      user,
      customExercises: customExercises.map((document) =>
        toSyncData("exercise", document)
      ) as UserExport["customExercises"],
      variants: variants.map((document) =>
        toSyncData("exerciseVariant", document)
      ) as UserExport["variants"],
      workoutTemplates: workoutTemplates.map((document) =>
        toSyncData("workoutTemplate", document)
      ) as UserExport["workoutTemplates"],
      routines: routines.map((document) =>
        toSyncData("routine", document)
      ) as UserExport["routines"],
      favorites: favorites.map((document) =>
        toSyncData("exerciseFavorite", document)
      ) as UserExport["favorites"],
      sessions: sessions.map((document) =>
        toSyncData("session", document)
      ) as UserExport["sessions"],
      settings: settingsRows[0]
        ? (toSyncData("settings", settingsRows[0]) as UserExport["settings"])
        : null,
    };
  }
}
