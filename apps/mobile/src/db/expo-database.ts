import type { SQLiteDatabase } from "expo-sqlite";

import type { SqlDatabase, SqlValue } from "./sql-database";

/** Binds the repository layer to the native Expo SQLite implementation. */
export function fromExpoDatabase(db: SQLiteDatabase): SqlDatabase {
  // Repositories open their own transaction, and a pull page nests them inside
  // one bigger transaction (data + cursor). SQLite has no nested BEGIN, so an
  // inner call simply joins the transaction already in progress.
  let transactionDepth = 0;

  return {
    async execAsync(sql) {
      await db.execAsync(sql);
    },
    async runAsync(sql, params: SqlValue[] = []) {
      return db.runAsync(sql, params);
    },
    async getFirstAsync<T>(sql: string, params: SqlValue[] = []) {
      return db.getFirstAsync<T>(sql, params);
    },
    async getAllAsync<T>(sql: string, params: SqlValue[] = []) {
      return db.getAllAsync<T>(sql, params);
    },
    async withTransactionAsync(task) {
      if (transactionDepth > 0) {
        await task();
        return;
      }
      transactionDepth += 1;
      try {
        await db.withTransactionAsync(task);
      } finally {
        transactionDepth -= 1;
      }
    },
  };
}
