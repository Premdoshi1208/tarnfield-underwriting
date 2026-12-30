export type SqlValue = string | number | null | Uint8Array;
export type SqlRow = Record<string, SqlValue>;

/**
 * The only view of SQLite that the services have. A Durable Object provides it
 * in production and node:sqlite provides it in the tests.
 */
export interface SqlStore {
  query<T extends SqlRow = SqlRow>(sql: string, ...params: SqlValue[]): T[];
  run(sql: string, ...params: SqlValue[]): void;
  /** Commits everything `work` wrote, or nothing when it throws. `work` must be synchronous. May be nested. */
  transaction<T>(work: () => T): T;
}

interface DurableStorage {
  sql: { exec(query: string, ...bindings: unknown[]): { toArray(): Array<Record<string, ArrayBuffer | string | number | null>>; readonly rowsWritten: number } };
  transactionSync<T>(work: () => T): T;
}

/** `onWrite` hears how many rows each statement wrote, the way the platform counts them. */
export function durableSqlStore(storage: DurableStorage, onWrite: (rows: number) => void = () => undefined): SqlStore {
  return {
    query<T extends SqlRow>(sql: string, ...params: SqlValue[]): T[] {
      const rows = storage.sql.exec(sql, ...params).toArray();
      for (const row of rows as SqlRow[]) {
        for (const [column, value] of Object.entries(row)) {
          if ((value as unknown) instanceof ArrayBuffer) row[column] = new Uint8Array(value as unknown as ArrayBuffer);
        }
      }
      return rows as T[];
    },
    run(sql, ...params) {
      onWrite(storage.sql.exec(sql, ...params).rowsWritten);
    },
    transaction: (work) => storage.transactionSync(work),
  };
}
