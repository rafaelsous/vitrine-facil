import * as SQLite from "expo-sqlite";

import type { OutboxOperation, OutboxStatus } from "./outbox";

/**
 * Persistência da fila offline em SQLite (expo-sqlite, já dependência
 * do projeto e presente no Expo Go). SQLite e não AsyncStorage: a
 * fila precisa de consulta por usuário/status, atualização atômica e
 * sobreviver a fechar o app no meio do envio. O AsyncStorage continua
 * sendo só o cache de leitura.
 *
 * A tabela é criada com IF NOT EXISTS e a versão do schema local fica
 * em PRAGMA user_version, para migration local futura entre versões
 * do app não quebrar pendência antiga.
 */

const DATABASE_NAME = "vitrine-facil-outbox.db";
const SCHEMA_VERSION = 1;

type OutboxRow = {
  id: string;
  store_id: string;
  user_id: string;
  type: OutboxOperation["type"];
  payload: string;
  depends_on: string | null;
  status: OutboxStatus;
  attempts: number;
  next_retry_at: number;
  last_error: string | null;
  created_at: number;
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function openOutboxDatabase(): Promise<SQLite.SQLiteDatabase> {
  databasePromise ??= (async () => {
    const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY NOT NULL,
        store_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        payload TEXT NOT NULL,
        depends_on TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        next_retry_at INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS outbox_user_created_idx
        ON outbox (user_id, created_at);
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
    // App fechado no meio do envio: 'syncing' volta a 'pending' na
    // abertura. O reenvio é seguro porque toda operação é idempotente
    // no servidor (client_request_id / PK gerada no cliente).
    await database.runAsync(
      "UPDATE outbox SET status = 'pending', next_retry_at = 0 WHERE status = 'syncing'",
    );
    return database;
  })();
  return databasePromise;
}

function rowToOperation(row: OutboxRow): OutboxOperation {
  return {
    id: row.id,
    storeId: row.store_id,
    userId: row.user_id,
    type: row.type,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    dependsOn: row.depends_on?.startsWith("[")
      ? (JSON.parse(row.depends_on) as string[])
      : row.depends_on,
    status: row.status,
    attempts: row.attempts,
    nextRetryAt: row.next_retry_at,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

/** Todas as pendências do usuário (todas as lojas), em ordem de criação. */
export async function loadOutboxOperations(userId: string): Promise<OutboxOperation[]> {
  const database = await openOutboxDatabase();
  const rows = await database.getAllAsync<OutboxRow>(
    "SELECT * FROM outbox WHERE user_id = ? ORDER BY created_at ASC",
    [userId],
  );
  return rows.map(rowToOperation);
}

export async function insertOutboxOperation(operation: OutboxOperation): Promise<void> {
  const database = await openOutboxDatabase();
  await database.runAsync(
    `INSERT INTO outbox
       (id, store_id, user_id, type, payload, depends_on, status,
        attempts, next_retry_at, last_error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      operation.id,
      operation.storeId,
      operation.userId,
      operation.type,
      JSON.stringify(operation.payload),
      Array.isArray(operation.dependsOn)
        ? JSON.stringify(operation.dependsOn)
        : (operation.dependsOn ?? null),
      operation.status,
      operation.attempts,
      operation.nextRetryAt,
      operation.lastError ?? null,
      operation.createdAt,
    ],
  );
}

/** Atualiza estado de uma operação (status, tentativas, backoff, erro). */
export async function updateOutboxOperation(
  id: string,
  changes: Partial<
    Pick<OutboxOperation, "status" | "attempts" | "nextRetryAt" | "lastError" | "payload">
  >,
): Promise<void> {
  const database = await openOutboxDatabase();
  const current = await database.getFirstAsync<OutboxRow>("SELECT * FROM outbox WHERE id = ?", [
    id,
  ]);
  if (!current) return;
  const next = { ...rowToOperation(current), ...changes };
  await database.runAsync(
    `UPDATE outbox
        SET status = ?, attempts = ?, next_retry_at = ?, last_error = ?, payload = ?
      WHERE id = ?`,
    [
      next.status,
      next.attempts,
      next.nextRetryAt,
      next.lastError ?? null,
      JSON.stringify(next.payload),
      id,
    ],
  );
}

/** Remove a operação: só após confirmação do servidor ou descarte explícito. */
export async function deleteOutboxOperation(id: string): Promise<void> {
  const database = await openOutboxDatabase();
  await database.runAsync("DELETE FROM outbox WHERE id = ?", [id]);
}
