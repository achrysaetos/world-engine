import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";

const createDatabasePath = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "world-ledger-"));
  return join(directory, "ledger.sqlite");
};

describe("SqliteWorldLedger schema bootstrap", () => {
  it("creates schema version 1 for a new in-memory database", () => {
    const ledger = new SqliteWorldLedger(":memory:");

    expect(ledger.schemaVersion()).toBe(1);

    ledger.close();
  });

  it("reopens an initialized database without changing its schema version", () => {
    const path = createDatabasePath();
    const first = new SqliteWorldLedger(path);
    first.close();

    const second = new SqliteWorldLedger(path);
    expect(second.schemaVersion()).toBe(1);
    second.close();
  });

  it("rejects databases newer than the supported schema", () => {
    const path = createDatabasePath();
    const database = new DatabaseSync(path);
    database.exec("PRAGMA user_version = 2");
    database.close();

    expect(() => new SqliteWorldLedger(path)).toThrow("newer than supported");
  });

  it("enforces foreign keys for dangling rows", () => {
    const path = createDatabasePath();
    const ledger = new SqliteWorldLedger(path);
    ledger.close();

    const database = new DatabaseSync(path);
    database.exec("PRAGMA foreign_keys = ON");

    expect(() => {
      database.prepare(
        `INSERT INTO branches (
          id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
        ) VALUES (?, ?, NULL, NULL, ?, ?)`,
      ).run("branch-1", "missing-world", "main", "2026-07-23T00:00:00.000Z");
    }).toThrow();

    database.close();
  });

  it("releases a database file when closed", () => {
    const path = createDatabasePath();
    const ledger = new SqliteWorldLedger(path);
    ledger.close();

    const reopened = new SqliteWorldLedger(path);
    reopened.close();
  });

  it("read-only opening rejects missing and uninitialized databases without changing them", () => {
    const missingPath = createDatabasePath();

    expect(() => new SqliteWorldLedger(missingPath, { mode: "read-only" })).toThrow();
    expect(existsSync(missingPath)).toBe(false);

    const uninitializedPath = createDatabasePath();
    const database = new DatabaseSync(uninitializedPath);
    database.close();

    expect(() => new SqliteWorldLedger(uninitializedPath, { mode: "read-only" })).toThrow(
      "schema version 1",
    );

    const verification = new DatabaseSync(uninitializedPath, { readOnly: true });
    expect(
      (verification.prepare("PRAGMA user_version").get() as { user_version: number }).user_version,
    ).toBe(0);
    verification.close();
  });
});
