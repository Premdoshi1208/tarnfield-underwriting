import type { SqlStore } from './sql';

/** Raise this when a table changes. Workspaces created by an older version then start again from the seed. */
export const SCHEMA_VERSION = 2;

/**
 * Bodies are JSON documents typed by `shared/domain.ts`. Columns exist only
 * where SQL needs them. Every secondary index would cost one more written row
 * per insert, so there are none beyond the keys.
 */
const TABLES = {
  meta: 'key TEXT PRIMARY KEY, value TEXT NOT NULL',
  // One row per submission that was created or changed here. Untouched seed submissions have none.
  submissions: 'id TEXT PRIMARY KEY, body TEXT NOT NULL',
  // Messages, documents, tasks, notes and other small records, merged over the seed by id.
  records: 'submission_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (submission_id, kind, id)',
  corrections: 'submission_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (submission_id, id)',
  analyses: 'submission_id TEXT NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (submission_id, version)',
  runs: 'id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL, queued_at TEXT NOT NULL, body TEXT NOT NULL',
  decisions: 'id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, body TEXT NOT NULL',
  document_texts: 'document_id TEXT PRIMARY KEY, body TEXT NOT NULL',
  document_files: 'document_id TEXT PRIMARY KEY, bytes BLOB NOT NULL',
  guides: 'version TEXT PRIMARY KEY, body TEXT NOT NULL',
  events: 'seq INTEGER PRIMARY KEY, body TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL',
} as const;

/** The database itself refuses to change these, whatever the code above it does. With each: what makes a new row one that is there already. */
const APPEND_ONLY: Partial<Record<keyof typeof TABLES, string>> = {
  events: 'seq >= NEW.seq',
  analyses: 'submission_id = NEW.submission_id AND version = NEW.version',
  corrections: 'submission_id = NEW.submission_id AND id = NEW.id',
  decisions: 'id = NEW.id OR idempotency_key = NEW.idempotency_key',
  guides: 'version = NEW.version',
};

/** INSERT OR REPLACE removes the old row without firing the delete trigger, so inserting has one of its own. */
const triggers = (table: string, isKnown: string) => {
  const refuse = `BEGIN SELECT RAISE(ABORT, '${table} is append-only'); END`;
  return [
    `CREATE TRIGGER ${table}_no_update BEFORE UPDATE ON ${table} ${refuse}`,
    `CREATE TRIGGER ${table}_no_delete BEFORE DELETE ON ${table} ${refuse}`,
    `CREATE TRIGGER ${table}_no_replace BEFORE INSERT ON ${table} WHEN EXISTS (SELECT 1 FROM ${table} WHERE ${isKnown}) ${refuse}`,
  ];
};

export function hasSchema(sql: SqlStore): boolean {
  return sql.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'").length > 0;
}

/** Creates empty tables, dropping any that exist. Call it inside the transaction that also writes the first rows. */
export function recreateSchema(sql: SqlStore): void {
  for (const table of Object.keys(TABLES)) sql.run(`DROP TABLE IF EXISTS ${table}`);
  for (const [table, columns] of Object.entries(TABLES)) sql.run(`CREATE TABLE ${table} (${columns})${table === 'events' ? '' : ' WITHOUT ROWID'}`);
  for (const [table, isKnown] of Object.entries(APPEND_ONLY)) triggers(table, isKnown).forEach((statement) => sql.run(statement));
}
