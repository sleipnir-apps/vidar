import type {
  TemplateBlock,
  TemplateItem,
  TemplateSet,
  WorkoutTemplateData,
  WorkoutTemplateDto,
} from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { cloneTemplateData } from "@/domain/template";
import { enqueueOperation } from "@/sync/operation-writer";

interface TemplateRow {
  id: string;
  name: string;
  note: string;
  data: string;
  created_at: string;
  updated_at: string;
}

interface BlockRow {
  id: string;
  template_id: string;
  position: number;
  kind: TemplateBlock["kind"];
  rounds: number;
  rest_after_block_sec: number;
}

interface ItemRow {
  id: string;
  block_id: string;
  position: number;
  exercise_id: string;
  fallback_variant_id: string | null;
  note: string | null;
  rest_sec: number | null;
}

interface SetRow {
  id: string;
  item_id: string;
  position: number;
  kind: TemplateSet["kind"];
  rest_sec: number | null;
  target_reps: number | null;
  target_weight_kg: number | null;
  target_duration_sec: number | null;
  target_distance_m: number | null;
}

export interface LoopReference {
  id: string;
  name: string;
}

/** Thrown when a loop still references the template being deleted. */
export class TemplateInUseError extends Error {
  constructor(readonly loops: LoopReference[]) {
    super("Template is used by a loop.");
    this.name = "TemplateInUseError";
  }
}

/** Reads and writes workout templates, blocks, items and planned sets. */
export class WorkoutTemplateRepository {
  constructor(private readonly db: SqlDatabase) {}

  async list(userId: string): Promise<WorkoutTemplateDto[]> {
    const rows = await this.db.getAllAsync<TemplateRow>(
      `SELECT id, name, note, data, created_at, updated_at FROM workout_templates
        WHERE user_id = ? AND deleted_at IS NULL
        ORDER BY updated_at DESC, name COLLATE NOCASE`,
      [userId]
    );
    return this.hydrate(rows);
  }

  async getById(userId: string, id: string): Promise<WorkoutTemplateDto | null> {
    const row = await this.db.getFirstAsync<TemplateRow>(
      `SELECT id, name, note, data, created_at, updated_at FROM workout_templates
        WHERE user_id = ? AND id = ? AND deleted_at IS NULL`,
      [userId, id]
    );
    if (!row) return null;
    const [template] = await this.hydrate([row]);
    return template ?? null;
  }

  async create(userId: string, data: WorkoutTemplateData): Promise<WorkoutTemplateDto> {
    const id = newId();
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO workout_templates
          (id, user_id, name, note, data, created_at, updated_at, deleted_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'pending')`,
        [
          id,
          userId,
          data.name,
          data.note ?? "",
          JSON.stringify({ note: data.note, blocks: data.blocks }),
          timestamp,
          timestamp,
        ]
      );
      await this.writeChildren(id, data.blocks);
      await enqueueOperation(this.db, {
        userId,
        entityType: "workoutTemplate",
        entityId: id,
        action: "create",
        payload: { ...data, createdAt: timestamp },
        updatedAt: timestamp,
      });
    });
    const created = await this.getById(userId, id);
    if (!created) throw new Error("Template creation failed.");
    return created;
  }

  async update(userId: string, id: string, data: WorkoutTemplateData): Promise<WorkoutTemplateDto> {
    const existing = await this.db.getFirstAsync<{ created_at: string }>(
      "SELECT created_at FROM workout_templates WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
      [id, userId]
    );
    if (!existing) throw new Error("Template not found.");
    const timestamp = nowIso();

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE workout_templates
          SET name = ?, note = ?, data = ?, updated_at = ?, sync_state = 'pending',
              sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [
          data.name,
          data.note ?? "",
          JSON.stringify({ note: data.note, blocks: data.blocks }),
          timestamp,
          id,
          userId,
        ]
      );
      await this.replaceChildren(id, data.blocks);
      await enqueueOperation(this.db, {
        userId,
        entityType: "workoutTemplate",
        entityId: id,
        action: "update",
        payload: { ...data, createdAt: existing.created_at },
        updatedAt: timestamp,
      });
    });

    const updated = await this.getById(userId, id);
    if (!updated) throw new Error("Template update failed.");
    return updated;
  }

  /** Soft delete, refused while a loop still references the template. */
  async delete(userId: string, id: string): Promise<void> {
    const loops = await this.loopsUsing(userId, id);
    if (loops.length > 0) throw new TemplateInUseError(loops);

    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE workout_templates
          SET deleted_at = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [timestamp, timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "workoutTemplate",
        entityId: id,
        action: "delete",
        payload: null,
        updatedAt: timestamp,
        deletedAt: timestamp,
      });
    });
  }

  async duplicate(userId: string, id: string): Promise<WorkoutTemplateDto> {
    const source = await this.getById(userId, id);
    if (!source) throw new Error("Template not found.");
    return this.create(
      userId,
      cloneTemplateData({ name: source.name, note: source.note, blocks: source.blocks }, " (copie)")
    );
  }

  /** Loops (active, archived or completed) whose entries reference the template. */
  async loopsUsing(userId: string, templateId: string): Promise<LoopReference[]> {
    return this.db.getAllAsync<LoopReference>(
      `SELECT DISTINCT r.id AS id, r.name AS name
        FROM routines r
        JOIN routine_entries e ON e.routine_id = r.id
        WHERE r.user_id = ? AND r.deleted_at IS NULL AND e.workout_template_id = ?
        ORDER BY r.name COLLATE NOCASE`,
      [userId, templateId]
    );
  }

  /** Exercise ids referenced by templates, optionally restricted to a subset. */
  async exerciseIds(userId: string, onlyTemplateIds?: string[]): Promise<string[]> {
    const filters = ["t.user_id = ?", "t.deleted_at IS NULL"];
    const params: string[] = [userId];
    if (onlyTemplateIds) {
      if (onlyTemplateIds.length === 0) return [];
      filters.push(`t.id IN (${onlyTemplateIds.map(() => "?").join(", ")})`);
      params.push(...onlyTemplateIds);
    }
    const rows = await this.db.getAllAsync<{ exercise_id: string }>(
      `SELECT DISTINCT i.exercise_id
        FROM workout_items i
        JOIN workout_blocks b ON b.id = i.block_id
        JOIN workout_templates t ON t.id = b.template_id
        WHERE ${filters.join(" AND ")}`,
      params
    );
    return rows.map((row) => row.exercise_id);
  }

  /** Applies a pulled template or tombstone. Caller enforces LWW. */
  async applyPull(
    userId: string,
    template: WorkoutTemplateDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO workout_templates
          (id, user_id, name, note, data, created_at, updated_at, deleted_at,
           sync_state, sync_error, synced_at, server_updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           note = excluded.note,
           data = excluded.data,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at,
           sync_state = 'synced',
           sync_error = NULL,
           synced_at = excluded.synced_at,
           server_updated_at = excluded.server_updated_at`,
        [
          template.id,
          userId,
          template.name,
          template.note ?? "",
          JSON.stringify({ note: template.note, blocks: template.blocks }),
          template.createdAt,
          template.updatedAt,
          deletedAt,
          nowIso(),
          serverUpdatedAt,
        ]
      );
      if (deletedAt === null) {
        await this.replaceChildren(template.id, template.blocks);
      }
    });
  }

  private async writeChildren(templateId: string, blocks: TemplateBlock[]): Promise<void> {
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
      const block = blocks[blockIndex];
      await this.db.runAsync(
        `INSERT INTO workout_blocks
          (id, template_id, position, kind, rounds, rest_after_block_sec)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [block.id, templateId, blockIndex, block.kind, block.rounds, block.restAfterBlockSec]
      );
      for (let itemIndex = 0; itemIndex < block.items.length; itemIndex += 1) {
        const item = block.items[itemIndex];
        await this.db.runAsync(
          `INSERT INTO workout_items
            (id, block_id, position, exercise_id, fallback_variant_id, note, rest_sec)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            item.id,
            block.id,
            itemIndex,
            item.exerciseId,
            item.fallbackVariantId,
            item.note,
            item.restSec,
          ]
        );
        for (let setIndex = 0; setIndex < item.sets.length; setIndex += 1) {
          const set = item.sets[setIndex];
          await this.db.runAsync(
            `INSERT INTO workout_sets
              (id, item_id, position, kind, rest_sec, target_reps, target_weight_kg,
               target_duration_sec, target_distance_m)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              set.id,
              item.id,
              setIndex,
              set.kind,
              set.restSec,
              set.target.reps,
              set.target.weightKg,
              set.target.durationSec,
              set.target.distanceM,
            ]
          );
        }
      }
    }
  }

  private async replaceChildren(templateId: string, blocks: TemplateBlock[]): Promise<void> {
    const blocks_ = await this.db.getAllAsync<{ id: string }>(
      "SELECT id FROM workout_blocks WHERE template_id = ?",
      [templateId]
    );
    for (const block of blocks_) {
      const items = await this.db.getAllAsync<{ id: string }>(
        "SELECT id FROM workout_items WHERE block_id = ?",
        [block.id]
      );
      for (const item of items) {
        await this.db.runAsync("DELETE FROM workout_sets WHERE item_id = ?", [item.id]);
      }
      await this.db.runAsync("DELETE FROM workout_items WHERE block_id = ?", [block.id]);
    }
    await this.db.runAsync("DELETE FROM workout_blocks WHERE template_id = ?", [templateId]);
    await this.writeChildren(templateId, blocks);
  }

  /** Loads blocks/items/sets for a batch of template rows. */
  private async hydrate(rows: TemplateRow[]): Promise<WorkoutTemplateDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const placeholders = ids.map(() => "?").join(", ");
    const blocks = await this.db.getAllAsync<BlockRow>(
      `SELECT * FROM workout_blocks WHERE template_id IN (${placeholders})
        ORDER BY template_id, position`,
      ids
    );
    const blockIds = blocks.map((block) => block.id);
    const items =
      blockIds.length === 0
        ? []
        : await this.db.getAllAsync<ItemRow>(
            `SELECT * FROM workout_items
              WHERE block_id IN (${blockIds.map(() => "?").join(", ")})
              ORDER BY block_id, position`,
            blockIds
          );
    const itemIds = items.map((item) => item.id);
    const sets =
      itemIds.length === 0
        ? []
        : await this.db.getAllAsync<SetRow>(
            `SELECT * FROM workout_sets
              WHERE item_id IN (${itemIds.map(() => "?").join(", ")})
              ORDER BY item_id, position`,
            itemIds
          );

    const setsByItem = new Map<string, TemplateSet[]>();
    for (const row of sets) {
      const list = setsByItem.get(row.item_id) ?? [];
      list.push({
        id: row.id,
        kind: row.kind,
        restSec: row.rest_sec,
        target: {
          reps: row.target_reps,
          weightKg: row.target_weight_kg,
          durationSec: row.target_duration_sec,
          distanceM: row.target_distance_m,
        },
      });
      setsByItem.set(row.item_id, list);
    }

    const itemsByBlock = new Map<string, TemplateItem[]>();
    for (const row of items) {
      const list = itemsByBlock.get(row.block_id) ?? [];
      list.push({
        id: row.id,
        exerciseId: row.exercise_id,
        note: row.note,
        restSec: row.rest_sec,
        fallbackVariantId: row.fallback_variant_id,
        sets: setsByItem.get(row.id) ?? [],
      });
      itemsByBlock.set(row.block_id, list);
    }

    const blocksByTemplate = new Map<string, TemplateBlock[]>();
    for (const row of blocks) {
      const list = blocksByTemplate.get(row.template_id) ?? [];
      list.push({
        id: row.id,
        kind: row.kind,
        rounds: row.rounds,
        restAfterBlockSec: row.rest_after_block_sec,
        items: itemsByBlock.get(row.id) ?? [],
      });
      blocksByTemplate.set(row.template_id, list);
    }

    return rows.map((row) => {
      let blocks = blocksByTemplate.get(row.id);
      if (!blocks) {
        // Legacy rows written before migration 2 only have the JSON aggregate.
        blocks = parseLegacyBlocks(row.data);
      }
      return {
        id: row.id,
        name: row.name,
        note: row.note.length > 0 ? row.note : null,
        blocks,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: null,
      };
    });
  }
}

function parseLegacyBlocks(data: string): TemplateBlock[] {
  try {
    const parsed = JSON.parse(data) as { blocks?: TemplateBlock[] };
    return Array.isArray(parsed.blocks) ? parsed.blocks : [];
  } catch {
    return [];
  }
}
