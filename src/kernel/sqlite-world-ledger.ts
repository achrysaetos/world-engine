import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export type LedgerOpenMode = "read-write" | "read-only";

export type SqliteWorldLedgerOptions = {
  mode?: LedgerOpenMode | undefined;
};

const schemaSql = `
  CREATE TABLE worlds (
    id TEXT PRIMARY KEY,
    seed_id TEXT NOT NULL,
    seed_version INTEGER NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE branches (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    parent_branch_id TEXT REFERENCES branches(id),
    forked_from_turn_id TEXT REFERENCES turns(id),
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE turns (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    ordinal INTEGER NOT NULL,
    player_input TEXT NOT NULL,
    committed_at TEXT NOT NULL,
    accepted_operations_json TEXT NOT NULL CHECK (json_valid(accepted_operations_json)),
    UNIQUE (branch_id, ordinal)
  ) STRICT;

  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    lineage_id TEXT NOT NULL,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    type TEXT NOT NULL,
    canonical_name TEXT,
    aliases_json TEXT NOT NULL CHECK (json_valid(aliases_json)),
    status TEXT NOT NULL,
    description TEXT,
    introduced_by_event_id TEXT NOT NULL REFERENCES events(id),
    valid_until_event_id TEXT REFERENCES events(id)
  ) STRICT;

  CREATE TABLE claims (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    scope TEXT NOT NULL,
    holder_id TEXT REFERENCES entities(id),
    subject_entity_ids_json TEXT NOT NULL CHECK (json_valid(subject_entity_ids_json)),
    relation_key TEXT,
    object_json TEXT CHECK (object_json IS NULL OR json_valid(object_json)),
    text TEXT NOT NULL,
    stance TEXT NOT NULL,
    confidence TEXT,
    status TEXT NOT NULL,
    visibility TEXT NOT NULL,
    source_event_id TEXT NOT NULL REFERENCES events(id),
    learned_by_event_id TEXT REFERENCES events(id),
    disclosed_by_event_id TEXT REFERENCES events(id),
    valid_until_event_id TEXT REFERENCES events(id)
  ) STRICT;

  CREATE TABLE events (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    turn_id TEXT NOT NULL REFERENCES turns(id),
    ordinal INTEGER NOT NULL,
    summary TEXT NOT NULL,
    participant_ids_json TEXT NOT NULL CHECK (json_valid(participant_ids_json)),
    location_id TEXT,
    UNIQUE (turn_id, ordinal)
  ) STRICT;

  CREATE TABLE event_links (
    from_event_id TEXT NOT NULL REFERENCES events(id),
    to_event_id TEXT NOT NULL REFERENCES events(id),
    type TEXT NOT NULL,
    PRIMARY KEY (from_event_id, to_event_id, type)
  ) STRICT;

  CREATE TABLE outcomes (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    turn_id TEXT NOT NULL REFERENCES turns(id),
    attempted_action TEXT NOT NULL,
    resolution TEXT NOT NULL,
    enabling_claim_ids_json TEXT NOT NULL CHECK (json_valid(enabling_claim_ids_json)),
    obstructing_claim_ids_json TEXT NOT NULL CHECK (json_valid(obstructing_claim_ids_json)),
    resulting_event_ids_json TEXT NOT NULL CHECK (json_valid(resulting_event_ids_json)),
    justification TEXT NOT NULL,
    UNIQUE (turn_id)
  ) STRICT;

  CREATE TABLE obligations (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    source_event_id TEXT NOT NULL REFERENCES events(id),
    participant_entity_ids_json TEXT NOT NULL CHECK (json_valid(participant_entity_ids_json)),
    kind TEXT NOT NULL,
    causal_strength TEXT NOT NULL,
    description TEXT,
    salience TEXT,
    trigger_json TEXT CHECK (trigger_json IS NULL OR json_valid(trigger_json)),
    prevention_conditions_json TEXT CHECK (prevention_conditions_json IS NULL OR json_valid(prevention_conditions_json)),
    name TEXT,
    actor_or_force_id TEXT REFERENCES entities(id),
    objective TEXT,
    stage INTEGER,
    stages_json TEXT CHECK (stages_json IS NULL OR json_valid(stages_json)),
    advancement_conditions_json TEXT CHECK (advancement_conditions_json IS NULL OR json_valid(advancement_conditions_json)),
    status TEXT NOT NULL
  ) STRICT;

  CREATE TABLE snapshots (
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    as_of_turn_id TEXT NOT NULL REFERENCES turns(id),
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    created_at TEXT NOT NULL,
    PRIMARY KEY (branch_id, as_of_turn_id)
  ) STRICT;

  CREATE INDEX turns_world_branch_idx ON turns (world_id, branch_id);
  CREATE INDEX turns_branch_ordinal_idx ON turns (branch_id, ordinal);
  CREATE INDEX entities_world_branch_idx ON entities (world_id, branch_id);
  CREATE INDEX entities_lineage_idx ON entities (lineage_id);
  CREATE INDEX claims_world_branch_idx ON claims (world_id, branch_id);
  CREATE INDEX events_world_branch_idx ON events (world_id, branch_id);
  CREATE INDEX events_turn_idx ON events (turn_id);
  CREATE INDEX event_links_to_event_idx ON event_links (to_event_id);
  CREATE INDEX outcomes_world_branch_idx ON outcomes (world_id, branch_id);
  CREATE INDEX obligations_world_branch_idx ON obligations (world_id, branch_id);
  CREATE INDEX obligations_branch_kind_idx ON obligations (branch_id, kind);
  CREATE INDEX snapshots_world_branch_idx ON snapshots (world_id, branch_id);
`;

export class SqliteWorldLedger {
  private readonly database: DatabaseSync;

  constructor(path: string, options: SqliteWorldLedgerOptions = {}) {
    const mode = options.mode ?? "read-write";

    if (mode === "read-only") {
      if (path === ":memory:" || !existsSync(path)) {
        throw new Error("Cannot open a missing database read-only");
      }

      const database = new DatabaseSync(path, { readOnly: true });
      try {
        database.exec("PRAGMA foreign_keys = ON");
        this.requireSchemaVersion(database, 1);
      } catch (error) {
        database.close();
        throw error;
      }
      this.database = database;
      return;
    }

    const database = new DatabaseSync(path);
    try {
      database.exec("PRAGMA foreign_keys = ON");
      database.exec("PRAGMA journal_mode = WAL");
      database.exec("PRAGMA busy_timeout = 5000");

      const version = this.readSchemaVersion(database);
      if (version > 1) {
        throw new Error(`Database schema version ${version} is newer than supported`);
      }
      if (version === 0) {
        this.bootstrap(database);
      }
    } catch (error) {
      database.close();
      throw error;
    }
    this.database = database;
  }

  close(): void {
    this.database.close();
  }

  schemaVersion(): number {
    return this.readSchemaVersion(this.database);
  }

  private bootstrap(database: DatabaseSync): void {
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(schemaSql);
      database.exec("PRAGMA user_version = 1");
      database.exec("COMMIT");
    } catch (error) {
      try {
        database.exec("ROLLBACK");
      } catch {
        // The transaction may already have been rolled back by SQLite.
      }
      throw error;
    }
  }

  private requireSchemaVersion(database: DatabaseSync, expected: number): void {
    const version = this.readSchemaVersion(database);
    if (version !== expected) {
      throw new Error(`Read-only opening requires schema version ${expected}, found ${version}`);
    }
  }

  private readSchemaVersion(database: DatabaseSync): number {
    const row = database.prepare("PRAGMA user_version").get() as { user_version: number };
    return row.user_version;
  }
}
