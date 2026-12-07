import {
  CustomExerciseInputSchema,
  UpdateCustomExerciseInputSchema,
  type CustomExerciseInput,
  type ExerciseDto,
  type ExerciseFilterValuesResponse,
  type UpdateCustomExerciseInput,
} from "@template/contracts";

import {
  buildExerciseSearchText,
  newId,
  nowIso,
  rowToExercise,
  type ExerciseRow,
  type LocalExercise,
} from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { enqueueOperation } from "@/sync/operation-writer";

export interface LocalExerciseFilters {
  search?: string;
  bodyPart?: string[];
  muscle?: string[];
  equipment?: string[];
  type?: string[];
  trackingType?: string[];
  source?: "all" | "catalog" | "custom";
  favoritesOnly?: boolean;
  page: number;
  limit: number;
}

export type LocalExerciseFacetFilters = Omit<LocalExerciseFilters, "page" | "limit">;

type FacetKey = "bodyPart" | "muscle" | "equipment" | "type" | "trackingType";

const FACET_KEYS: FacetKey[] = ["bodyPart", "muscle", "equipment", "type", "trackingType"];

interface SqlCondition {
  clause: string;
  params: Array<string | number>;
}

interface ExerciseConditions {
  clauses: string[];
  params: Array<string | number>;
  facets: Record<FacetKey, SqlCondition | null>;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function inCondition(column: string, values: string[] | undefined): SqlCondition | null {
  if (!values?.length) return null;
  return {
    clause: `e.${column} IN (${placeholders(values.length)})`,
    params: [...values],
  };
}

function muscleCondition(values: string[] | undefined): SqlCondition | null {
  if (!values?.length) return null;
  const slot = placeholders(values.length);
  return {
    clause: `(e.target IN (${slot}) OR EXISTS (SELECT 1 FROM exercise_muscles m WHERE m.exercise_id = e.id AND m.muscle IN (${slot})))`,
    params: [...values, ...values],
  };
}

export interface LocalExercisePage {
  data: LocalExercise[];
  total: number;
  totalPages: number;
}

interface FilterValueRow {
  value: string;
  count: number;
}

/** Reads and writes exercises (catalog + custom) in the local database. */
export class ExerciseRepository {
  constructor(private readonly db: SqlDatabase) {}

  async countVisible(userId: string): Promise<number> {
    const row = await this.db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM exercises
        WHERE deleted_at IS NULL AND (source = 'catalog' OR user_id = ?)`,
      [userId]
    );
    return row?.count ?? 0;
  }

  async countCatalog(): Promise<number> {
    const row = await this.db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM exercises WHERE source = 'catalog' AND deleted_at IS NULL"
    );
    return row?.count ?? 0;
  }

  async getById(userId: string, id: string): Promise<LocalExercise | null> {
    const row = await this.db.getFirstAsync<ExerciseRow>(
      `SELECT e.*,
        EXISTS(
          SELECT 1 FROM exercise_favorites f
          WHERE f.exercise_id = e.id AND f.user_id = ? AND f.deleted_at IS NULL
        ) AS is_favorite
       FROM exercises e
       WHERE e.id = ? AND e.deleted_at IS NULL
         AND (e.source = 'catalog' OR e.user_id = ?)`,
      [userId, id, userId]
    );
    return row ? rowToExercise(row) : null;
  }

  async list(userId: string, filters: LocalExerciseFilters): Promise<LocalExercisePage> {
    const { where, params } = this.whereFor(this.buildConditions(userId, filters));

    const countRow = await this.db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM exercises e WHERE ${where}`,
      params
    );
    const total = countRow?.count ?? 0;
    const offset = (filters.page - 1) * filters.limit;

    const rows = await this.db.getAllAsync<ExerciseRow>(
      `SELECT e.*,
        EXISTS(
          SELECT 1 FROM exercise_favorites f
          WHERE f.exercise_id = e.id AND f.user_id = ? AND f.deleted_at IS NULL
        ) AS is_favorite
       FROM exercises e
       WHERE ${where}
       ORDER BY e.name COLLATE NOCASE ASC, e.id ASC
       LIMIT ? OFFSET ?`,
      [userId, ...params, filters.limit, offset]
    );

    return {
      data: rows.map(rowToExercise),
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    };
  }

  /**
   * Offline facet values and counts. A facet's counts are computed with the
   * other active filters applied (its own selection is excluded), so picking
   * "taille" shows how many matching exercises each muscle has. Every known
   * value stays listed, with a count of 0 when the filters exclude it.
   */
  async getFilterValues(
    userId: string,
    filters: LocalExerciseFacetFilters = {}
  ): Promise<ExerciseFilterValuesResponse> {
    const conditions = this.buildConditions(userId, filters);
    const knownValues = `e.deleted_at IS NULL AND (e.source = 'catalog' OR e.user_id = ?)`;

    const countForColumn = (column: string, exclude?: FacetKey): Promise<FilterValueRow[]> => {
      const { where, params } = this.whereFor(conditions, exclude);
      return this.db.getAllAsync<FilterValueRow>(
        `SELECT v.value AS value, COALESCE(c.count, 0) AS count
           FROM (
             SELECT DISTINCT e.${column} AS value FROM exercises e
             WHERE ${knownValues}
           ) v
           LEFT JOIN (
             SELECT e.${column} AS value, COUNT(*) AS count FROM exercises e
             WHERE ${where}
             GROUP BY e.${column}
           ) c ON c.value = v.value
           ORDER BY v.value COLLATE NOCASE`,
        [userId, ...params]
      );
    };

    const { where: muscleWhere, params: muscleParams } = this.whereFor(conditions, "muscle");

    const [bodyParts, equipments, targets, types, tracking, muscles] = await Promise.all([
      countForColumn("body_part", "bodyPart"),
      countForColumn("equipment", "equipment"),
      countForColumn("target"),
      countForColumn("type", "type"),
      countForColumn("tracking_type", "trackingType"),
      this.db.getAllAsync<FilterValueRow>(
        `SELECT v.value AS value, COALESCE(c.count, 0) AS count
           FROM (
             SELECT DISTINCT m.muscle AS value
             FROM exercise_muscles m
             JOIN exercises e ON e.id = m.exercise_id
             WHERE ${knownValues}
           ) v
           LEFT JOIN (
             SELECT m.muscle AS value, COUNT(DISTINCT e.id) AS count
             FROM exercise_muscles m
             JOIN exercises e ON e.id = m.exercise_id
             WHERE ${muscleWhere}
             GROUP BY m.muscle
           ) c ON c.value = v.value
           ORDER BY v.value COLLATE NOCASE`,
        [userId, ...muscleParams]
      ),
    ]);

    return {
      bodyPart: bodyParts,
      equipment: equipments,
      target: targets,
      muscle: muscles,
      type: types,
      trackingType: tracking,
    };
  }

  /** Shared base clauses (visibility, search, favorites) and per-facet clauses. */
  private buildConditions(userId: string, filters: LocalExerciseFacetFilters): ExerciseConditions {
    const clauses = ["e.deleted_at IS NULL"];
    const params: Array<string | number> = [];

    if (filters.source === "catalog") {
      clauses.push("e.source = 'catalog'");
    } else if (filters.source === "custom") {
      clauses.push("e.source = 'custom' AND e.user_id = ?");
      params.push(userId);
    } else {
      clauses.push("(e.source = 'catalog' OR e.user_id = ?)");
      params.push(userId);
    }

    if (filters.search) {
      const needle = buildExerciseSearchText({
        name: filters.search,
        bodyPart: "",
        equipment: "",
        target: "",
        muscleGroup: "",
        secondaryMuscles: [],
        type: "",
      });
      if (needle.length > 0) {
        clauses.push("INSTR(e.search_text, ?) > 0");
        params.push(needle);
      }
    }

    if (filters.favoritesOnly) {
      clauses.push(
        "EXISTS (SELECT 1 FROM exercise_favorites f WHERE f.exercise_id = e.id AND f.user_id = ? AND f.deleted_at IS NULL)"
      );
      params.push(userId);
    }

    return {
      clauses,
      params,
      facets: {
        bodyPart: inCondition("body_part", filters.bodyPart),
        muscle: muscleCondition(filters.muscle),
        equipment: inCondition("equipment", filters.equipment),
        type: inCondition("type", filters.type),
        trackingType: inCondition("tracking_type", filters.trackingType),
      },
    };
  }

  private whereFor(
    conditions: ExerciseConditions,
    exclude?: FacetKey
  ): { where: string; params: Array<string | number> } {
    const clauses = [...conditions.clauses];
    const params = [...conditions.params];
    for (const key of FACET_KEYS) {
      if (key === exclude) continue;
      const facet = conditions.facets[key];
      if (!facet) continue;
      clauses.push(facet.clause);
      params.push(...facet.params);
    }
    return { where: clauses.join(" AND "), params };
  }

  /** Cheap local suggestions when `/similar` is unreachable. */
  async suggestSimilar(
    userId: string,
    exercise: { id: string; bodyPart: string; target: string },
    limit = 8
  ): Promise<LocalExercise[]> {
    const rows = await this.db.getAllAsync<ExerciseRow>(
      `SELECT e.*, 0 AS is_favorite FROM exercises e
        WHERE e.deleted_at IS NULL AND e.id != ?
          AND (e.body_part = ? OR e.target = ?)
          AND (e.source = 'catalog' OR e.user_id = ?)
        ORDER BY (e.body_part = ?) DESC, e.name COLLATE NOCASE ASC
        LIMIT ?`,
      [exercise.id, exercise.bodyPart, exercise.target, userId, exercise.bodyPart, limit]
    );
    return rows.map(rowToExercise);
  }

  async upsertCatalog(exercises: ExerciseDto[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (const exercise of exercises) {
        await this.writeExerciseRow({
          ...exercise,
          userId: null,
          source: "catalog",
          syncState: "synced",
        });
      }
    });
  }

  /** Applies a pulled custom exercise. Caller enforces last-write-wins. */
  async applyPull(
    userId: string,
    exercise: ExerciseDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    if (exercise.source !== "custom") return;
    await this.db.withTransactionAsync(async () => {
      await this.writeExerciseRow({
        ...exercise,
        userId,
        source: "custom",
        syncState: "synced",
        serverUpdatedAt,
        deletedAt,
      });
    });
  }

  async createCustom(userId: string, input: CustomExerciseInput): Promise<LocalExercise> {
    const parsed = CustomExerciseInputSchema.parse(input);
    const id = newId();
    const timestamp = nowIso();

    await this.db.withTransactionAsync(async () => {
      const exercise = this.toLocalExercise(id, userId, "custom", parsed, timestamp, timestamp);
      await this.writeExerciseRow({ ...exercise, syncState: "pending" });
      await enqueueOperation(this.db, {
        userId,
        entityType: "exercise",
        entityId: id,
        action: "create",
        payload: { ...parsed, createdAt: timestamp },
        updatedAt: timestamp,
      });
    });

    const created = await this.getById(userId, id);
    if (!created) throw new Error("Created exercise is not readable.");
    return created;
  }

  async updateCustom(
    userId: string,
    id: string,
    patch: UpdateCustomExerciseInput
  ): Promise<LocalExercise> {
    const existing = await this.getById(userId, id);
    if (!existing || existing.source !== "custom") {
      throw new Error("Custom exercise not found.");
    }
    const parsedPatch = UpdateCustomExerciseInputSchema.parse(patch);
    const merged = CustomExerciseInputSchema.parse({
      name: existing.name,
      type: existing.type,
      bodyPart: existing.bodyPart,
      equipment: existing.equipment,
      target: existing.target,
      muscleGroup: existing.muscleGroup,
      secondaryMuscles: existing.secondaryMuscles,
      instructions: existing.instructions,
      instructionSteps: existing.instructionSteps,
      trackingType: existing.trackingType,
      ...parsedPatch,
    });
    const timestamp = nowIso();

    await this.db.withTransactionAsync(async () => {
      await this.writeExerciseRow({
        ...this.toLocalExercise(id, userId, "custom", merged, existing.createdAt, timestamp),
        syncState: "pending",
        syncError: null,
      });
      await enqueueOperation(this.db, {
        userId,
        entityType: "exercise",
        entityId: id,
        action: "update",
        payload: { ...merged, createdAt: existing.createdAt },
        updatedAt: timestamp,
      });
    });

    const updated = await this.getById(userId, id);
    if (!updated) throw new Error("Updated exercise is not readable.");
    return updated;
  }

  async deleteCustom(userId: string, id: string): Promise<void> {
    const existing = await this.getById(userId, id);
    if (!existing || existing.source !== "custom") {
      throw new Error("Custom exercise not found.");
    }
    const timestamp = nowIso();

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE exercises
          SET deleted_at = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [timestamp, timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "exercise",
        entityId: id,
        action: "delete",
        payload: null,
        updatedAt: timestamp,
        deletedAt: timestamp,
      });
    });
  }

  private toLocalExercise(
    id: string,
    userId: string | null,
    source: "catalog" | "custom",
    input: CustomExerciseInput,
    createdAt: string,
    updatedAt: string
  ): ExerciseDto & { userId: string | null } {
    return {
      id,
      source,
      name: input.name,
      type: input.type,
      bodyPart: input.bodyPart,
      equipment: input.equipment,
      target: input.target,
      muscleGroup: input.muscleGroup ?? input.target,
      secondaryMuscles: input.secondaryMuscles,
      instructions: input.instructions,
      instructionSteps: input.instructionSteps,
      trackingType: input.trackingType,
      image: null,
      gifUrl: null,
      attribution: null,
      createdAt,
      updatedAt,
      userId,
    };
  }

  private async writeExerciseRow(
    exercise: ExerciseDto & {
      userId: string | null;
      syncState: "synced" | "pending" | "error";
      syncError?: string | null;
      serverUpdatedAt?: string | null;
      deletedAt?: string | null;
    }
  ): Promise<void> {
    const searchText = buildExerciseSearchText(exercise);
    const deletedAt = exercise.deletedAt ?? null;
    await this.db.runAsync(
      `INSERT INTO exercises (
        id, user_id, source, name, search_text, type, body_part, equipment, target,
        muscle_group, secondary_muscles, instructions, instruction_steps, tracking_type,
        image, gif_url, attribution, created_at, updated_at, deleted_at,
        sync_state, sync_error, synced_at, server_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        user_id = excluded.user_id,
        source = excluded.source,
        name = excluded.name,
        search_text = excluded.search_text,
        type = excluded.type,
        body_part = excluded.body_part,
        equipment = excluded.equipment,
        target = excluded.target,
        muscle_group = excluded.muscle_group,
        secondary_muscles = excluded.secondary_muscles,
        instructions = excluded.instructions,
        instruction_steps = excluded.instruction_steps,
        tracking_type = excluded.tracking_type,
        image = excluded.image,
        gif_url = excluded.gif_url,
        attribution = excluded.attribution,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at,
        sync_state = excluded.sync_state,
        sync_error = excluded.sync_error,
        synced_at = excluded.synced_at,
        server_updated_at = COALESCE(excluded.server_updated_at, exercises.server_updated_at)`,
      [
        exercise.id,
        exercise.userId,
        exercise.source,
        exercise.name,
        searchText,
        exercise.type,
        exercise.bodyPart,
        exercise.equipment,
        exercise.target,
        exercise.muscleGroup,
        JSON.stringify(exercise.secondaryMuscles),
        exercise.instructions,
        JSON.stringify(exercise.instructionSteps),
        exercise.trackingType,
        exercise.image,
        exercise.gifUrl,
        exercise.attribution,
        exercise.createdAt,
        exercise.updatedAt,
        deletedAt,
        exercise.syncState,
        exercise.syncError ?? null,
        exercise.syncState === "synced" ? nowIso() : null,
        exercise.serverUpdatedAt ?? null,
      ]
    );

    await this.db.runAsync("DELETE FROM exercise_muscles WHERE exercise_id = ?", [exercise.id]);
    const muscles = new Set<string>([exercise.target, ...exercise.secondaryMuscles]);
    for (const muscle of muscles) {
      await this.db.runAsync(
        "INSERT OR IGNORE INTO exercise_muscles (exercise_id, muscle, is_secondary) VALUES (?, ?, ?)",
        [exercise.id, muscle, muscle !== exercise.target ? 1 : 0]
      );
    }
  }
}
