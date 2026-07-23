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

const createVersionOneDatabase = (path: string) => {
  const database = new DatabaseSync(path);
  database.exec(`
    CREATE TABLE turns (
      id TEXT PRIMARY KEY,
      player_input TEXT NOT NULL
    ) STRICT;
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      canonical_name TEXT
    ) STRICT;
    INSERT INTO turns (id, player_input)
      VALUES ('turn-v1', 'I inspect the archive.');
    INSERT INTO entities (id, canonical_name)
      VALUES ('entity-v1', 'Mara Venn');
    PRAGMA user_version = 1;
  `);
  database.close();
};

describe("SqliteWorldLedger schema bootstrap", () => {
  it("creates schema version 2 with artifact storage and entity roles", () => {
    const ledger = new SqliteWorldLedger(":memory:");

    expect(ledger.schemaVersion()).toBe(2);

    ledger.close();

    const path = createDatabasePath();
    const fileLedger = new SqliteWorldLedger(path);
    fileLedger.close();
    const database = new DatabaseSync(path, { readOnly: true });
    const table = database.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'turn_artifacts'",
    ).get() as { sql: string } | undefined;
    const entityColumns = database.prepare(
      "PRAGMA table_info(entities)",
    ).all() as unknown as Array<{ name: string; notnull: number }>;
    expect(table?.sql).toContain("turn_artifacts");
    expect(entityColumns).toContainEqual(expect.objectContaining({
      name: "role",
      notnull: 0,
    }));
    database.close();
  });

  it("reopens an initialized database without changing its schema version", () => {
    const path = createDatabasePath();
    const first = new SqliteWorldLedger(path);
    first.close();

    const second = new SqliteWorldLedger(path);
    expect(second.schemaVersion()).toBe(2);
    second.close();
  });

  it("rejects databases newer than the supported schema", () => {
    const path = createDatabasePath();
    const database = new DatabaseSync(path);
    database.exec("PRAGMA user_version = 3");
    database.close();

    expect(() => new SqliteWorldLedger(path)).toThrow("newer than supported");
  });

  it("migrates writable version 1 databases atomically without changing existing rows", () => {
    const path = createDatabasePath();
    createVersionOneDatabase(path);

    const ledger = new SqliteWorldLedger(path);
    expect(ledger.schemaVersion()).toBe(2);
    ledger.close();

    const database = new DatabaseSync(path, { readOnly: true });
    expect(database.prepare("SELECT * FROM turns").all()).toEqual([{
      id: "turn-v1",
      player_input: "I inspect the archive.",
    }]);
    expect(database.prepare(
      "SELECT id, canonical_name, role FROM entities",
    ).all()).toEqual([{
      id: "entity-v1",
      canonical_name: "Mara Venn",
      role: null,
    }]);
    expect(database.prepare(
      "SELECT COUNT(*) AS count FROM turn_artifacts",
    ).get()).toEqual({ count: 0 });
    database.close();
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
      "schema version 2",
    );

    const verification = new DatabaseSync(uninitializedPath, { readOnly: true });
    expect(
      (verification.prepare("PRAGMA user_version").get() as { user_version: number }).user_version,
    ).toBe(0);
    verification.close();
  });

  it("read-only opening requires schema version 2 and does not migrate version 1", () => {
    const path = createDatabasePath();
    createVersionOneDatabase(path);

    expect(() => new SqliteWorldLedger(path, { mode: "read-only" })).toThrow(
      "schema version 2",
    );

    const database = new DatabaseSync(path, { readOnly: true });
    expect(
      (database.prepare("PRAGMA user_version").get() as { user_version: number })
        .user_version,
    ).toBe(1);
    expect(database.prepare(
      "SELECT COUNT(*) AS count FROM pragma_table_info('entities') WHERE name = 'role'",
    ).get()).toEqual({ count: 0 });
    database.close();
  });

  it("checks every artifact JSON column with json_valid", () => {
    const path = createDatabasePath();
    const ledger = new SqliteWorldLedger(path);
    const created = ledger.createWorld({
      seedId: "salt-archive",
      seedVersion: 1,
      title: "The Salt Archive",
      rootBranchName: "main",
    });
    ledger.close();

    const database = new DatabaseSync(path);
    database.exec("PRAGMA foreign_keys = ON");
    database.prepare(
      `INSERT INTO turns (
        id, world_id, branch_id, ordinal, player_input, committed_at,
        accepted_operations_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      "turn-1",
      created.world.id,
      created.rootBranch.id,
      1,
      "I inspect the archive.",
      "2026-07-23T00:00:00.000Z",
      "[]",
    );

    const jsonColumns = [
      "implication_dispositions_json",
      "context_selection_json",
      "validation_results_json",
      "model_attempts_json",
      "accepted_response_json",
    ] as const;
    for (const invalidColumn of jsonColumns) {
      const values = Object.fromEntries(jsonColumns.map((column) => [
        column,
        column === invalidColumn ? "not-json" : "[]",
      ]));
      expect(() => database.prepare(
        `INSERT INTO turn_artifacts (
          turn_id, narration, implication_dispositions_json,
          context_selection_json, validation_results_json,
          model_attempts_json, prompt_version, repair_count,
          accepted_response_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        "turn-1",
        "The archive waits.",
        values.implication_dispositions_json!,
        values.context_selection_json!,
        values.validation_results_json!,
        values.model_attempts_json!,
        1,
        0,
        values.accepted_response_json!,
      )).toThrow();
    }
    database.close();
  });
});
