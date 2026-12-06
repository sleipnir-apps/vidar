import { Database } from "bun:sqlite";

import type { SqlDatabase, SqlValue } from "@/db/sql-database";

/**
 * In-memory SQLite for unit tests. The app runs on `expo-sqlite`; both bind the
 * same `SqlDatabase` surface, so migrations and repositories are exercised
 * without a device.
 */
export interface TestDatabase extends SqlDatabase {
  close: () => void;
}

export function createTestDatabase(): TestDatabase {
  const db = new Database(":memory:");
  let transactionDepth = 0;

  return {
    async execAsync(sql) {
      db.exec(sql);
    },
    async runAsync(sql, params: SqlValue[] = []) {
      const result = db.query(sql).run(...params);
      return {
        changes: result.changes,
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(sql: string, params: SqlValue[] = []) {
      return (db.query(sql).get(...params) as T | null) ?? null;
    },
    async getAllAsync<T>(sql: string, params: SqlValue[] = []) {
      return db.query(sql).all(...params) as T[];
    },
    async withTransactionAsync(task) {
      if (transactionDepth > 0) {
        await task();
        return;
      }
      transactionDepth += 1;
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      } finally {
        transactionDepth -= 1;
      }
    },
    close() {
      db.close();
    },
  };
}
