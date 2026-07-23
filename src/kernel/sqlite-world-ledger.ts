import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  acceptedTurnRecordSchema,
  acceptedTurnDraftSchema,
  branchCommitContextInputSchema,
  branchCommitContextSchema,
  branchRecordSchema,
  committedTurnSchema,
  createWorldInputSchema,
  eventLinkRecordSchema,
  eventRecordSchema,
  forkBeforeTurnInputSchema,
  forkBranchInputSchema,
  outcomeRecordSchema,
  reconstructedStateSchema,
  turnArtifactDraftSchema,
  turnArtifactRecordSchema,
  worldRecordSchema,
} from "./schemas.js";
import {
  replayAcceptedTurns,
  type StoredAcceptedTurn,
} from "./reconstruct-state.js";
import {
  resolveAcceptedTurn,
  type AcceptedTurnVisibility,
} from "./resolve-accepted-turn.js";
import { inspectBranch as buildBranchInspection } from "./inspect-branch.js";
import type {
  AcceptedTurnDraft,
  BranchCommitContext,
  BranchCommitContextInput,
  BranchInspection,
  BranchRecord,
  CommittedTurn,
  CreateWorldInput,
  CreatedWorld,
  EntityKind,
  EntityRole,
  ForkBeforeTurnInput,
  ForkBranchInput,
  ObligationRecord,
  ReconstructedState,
  TurnArtifactDraft,
  TurnArtifactRecord,
  WorldRecord,
} from "./types.js";

export type LedgerOpenMode = "read-write" | "read-only";

export type SqliteWorldLedgerOptions = {
  mode?: LedgerOpenMode | undefined;
  now?: (() => string) | undefined;
  generateId?: (() => string) | undefined;
  beforeWriteStage?: ((
    stage:
      | "turn"
      | "events"
      | "entities"
      | "claims"
      | "obligations"
      | "outcome"
      | "links"
      | "artifacts",
  ) => void) | undefined;
};

type WorldRow = {
  id: string;
  seed_id: string;
  seed_version: number;
  title: string;
  created_at: string;
};

type BranchRow = {
  id: string;
  world_id: string;
  parent_branch_id: string | null;
  forked_from_turn_id: string | null;
  name: string;
  created_at: string;
};

type HeadTurnRow = {
  id: string;
  ordinal: number;
};

type AcceptedTurnRow = {
  id: string;
  world_id: string;
  branch_id: string;
  ordinal: number;
  player_input: string;
  committed_at: string;
  accepted_operations_json: string;
};

type EffectiveBranchHistory = {
  branch: BranchRecord;
  lineage: BranchRecord[];
  turns: AcceptedTurnRow[];
};

type EventRow = {
  id: string;
  world_id: string;
  branch_id: string;
  turn_id: string;
  ordinal: number;
  summary: string;
  participant_ids_json: string;
  location_id: string | null;
};

type OutcomeRow = {
  id: string;
  world_id: string;
  branch_id: string;
  turn_id: string;
  attempted_action: string;
  resolution: string;
  enabling_claim_ids_json: string;
  obstructing_claim_ids_json: string;
  resulting_event_ids_json: string;
  justification: string;
};

type EventLinkRow = {
  from_event_id: string;
  to_event_id: string;
  type: string;
};

type TurnArtifactRow = {
  turn_id: string;
  narration: string;
  implication_dispositions_json: string;
  context_selection_json: string;
  validation_results_json: string;
  model_attempts_json: string;
  prompt_version: number;
  repair_count: number;
  accepted_response_json: string;
};

type VisibleObligationRow = {
  id: string;
  kind: ObligationRecord["kind"];
};

type CommitVisibleEntity = {
  id: string;
  lineageId: string;
  type: EntityKind;
  role?: EntityRole | undefined;
};

type CommitVisibility = Omit<AcceptedTurnVisibility, "entities"> & {
  entities: Map<string, CommitVisibleEntity>;
};

const turnArtifactsSchemaSql = `
  CREATE TABLE turn_artifacts (
    turn_id TEXT PRIMARY KEY NOT NULL REFERENCES turns(id),
    narration TEXT NOT NULL,
    implication_dispositions_json TEXT NOT NULL
      CHECK (json_valid(implication_dispositions_json)),
    context_selection_json TEXT NOT NULL
      CHECK (json_valid(context_selection_json)),
    validation_results_json TEXT NOT NULL
      CHECK (json_valid(validation_results_json)),
    model_attempts_json TEXT NOT NULL
      CHECK (json_valid(model_attempts_json)),
    prompt_version INTEGER NOT NULL,
    repair_count INTEGER NOT NULL CHECK (repair_count IN (0, 1)),
    accepted_response_json TEXT NOT NULL
      CHECK (json_valid(accepted_response_json))
  ) STRICT;
`;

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

  ${turnArtifactsSchemaSql}

  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    lineage_id TEXT NOT NULL,
    world_id TEXT NOT NULL REFERENCES worlds(id),
    branch_id TEXT NOT NULL REFERENCES branches(id),
    type TEXT NOT NULL,
    role TEXT CHECK (role IS NULL OR role = 'player_character'),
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
  private readonly now: () => string;
  private readonly generateId: () => string;
  private readonly beforeWriteStage:
    NonNullable<SqliteWorldLedgerOptions["beforeWriteStage"]>;

  constructor(path: string, options: SqliteWorldLedgerOptions = {}) {
    const mode = options.mode ?? "read-write";
    this.now = options.now ?? (() => new Date().toISOString());
    this.generateId = options.generateId ?? randomUUID;
    this.beforeWriteStage = options.beforeWriteStage ?? (() => undefined);

    if (mode === "read-only") {
      if (path === ":memory:" || !existsSync(path)) {
        throw new Error("Cannot open a missing database read-only");
      }

      const database = new DatabaseSync(path, { readOnly: true });
      try {
        database.exec("PRAGMA foreign_keys = ON");
        this.requireSchemaVersion(database, 2);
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
      if (version > 2) {
        throw new Error(`Database schema version ${version} is newer than supported`);
      }
      if (version === 0) {
        this.bootstrap(database);
      } else if (version === 1) {
        this.migrateVersionOne(database);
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

  createWorld(input: CreateWorldInput): CreatedWorld {
    const validatedInput = createWorldInputSchema.parse(input);
    const createdAt = this.now();
    const world = worldRecordSchema.parse({
      id: this.generateId(),
      seedId: validatedInput.seedId,
      seedVersion: validatedInput.seedVersion,
      title: validatedInput.title,
      createdAt,
    });
    const rootBranch = branchRecordSchema.parse({
      id: this.generateId(),
      worldId: world.id,
      name: validatedInput.rootBranchName,
      createdAt,
    });

    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.prepare(
        `INSERT INTO worlds (id, seed_id, seed_version, title, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(world.id, world.seedId, world.seedVersion, world.title, world.createdAt);
      this.database.prepare(
        `INSERT INTO branches (
          id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
        ) VALUES (?, ?, NULL, NULL, ?, ?)`,
      ).run(rootBranch.id, rootBranch.worldId, rootBranch.name, rootBranch.createdAt);
      this.database.exec("COMMIT");
    } catch (error) {
      try {
        this.database.exec("ROLLBACK");
      } catch {
        // The transaction may already have been rolled back by SQLite.
      }
      throw error;
    }

    return { world, rootBranch };
  }

  getWorld(worldId: string): WorldRecord | undefined {
    const row = this.database.prepare(
      "SELECT id, seed_id, seed_version, title, created_at FROM worlds WHERE id = ?",
    ).get(worldId) as WorldRow | undefined;

    return row ? this.parseWorld(row) : undefined;
  }

  getBranch(branchId: string): BranchRecord | undefined {
    const row = this.database.prepare(
      `SELECT id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
       FROM branches WHERE id = ?`,
    ).get(branchId) as BranchRow | undefined;

    return row ? this.parseBranch(row) : undefined;
  }

  getBranchCommitContext(
    input: BranchCommitContextInput,
  ): BranchCommitContext {
    const validatedInput = branchCommitContextInputSchema.parse(input);
    const world = this.getWorld(validatedInput.worldId);
    if (!world) {
      throw new Error(`World ${validatedInput.worldId} does not exist`);
    }
    const branch = this.getBranch(validatedInput.branchId);
    if (!branch) {
      throw new Error(`Branch ${validatedInput.branchId} does not exist`);
    }
    if (branch.worldId !== world.id) {
      throw new Error(
        `Branch ${branch.id} belongs to world ${branch.worldId}, expected ${world.id}`,
      );
    }

    const head = this.readHeadTurn(branch.id);
    return branchCommitContextSchema.parse({
      headTurnId: head?.id ?? null,
      nextOrdinal: (head?.ordinal ?? 0) + 1,
    });
  }

  getBranchLineage(worldId: string, branchId: string): BranchRecord[] {
    if (!this.getWorld(worldId)) {
      throw new Error(`World ${worldId} does not exist`);
    }
    return this.loadEffectiveBranchHistory(worldId, branchId).lineage;
  }

  forkBranch(input: ForkBranchInput): BranchRecord {
    const fork = forkBranchInputSchema.parse(input);

    this.database.exec("BEGIN IMMEDIATE");
    try {
      if (!this.getWorld(fork.worldId)) {
        throw new Error(`World ${fork.worldId} does not exist`);
      }
      const source = this.loadEffectiveBranchHistory(
        fork.worldId,
        fork.sourceBranchId,
      );
      if (
        fork.throughTurnId !== null
        && !source.turns.some((turn) => turn.id === fork.throughTurnId)
      ) {
        throw new Error(
          `Turn ${fork.throughTurnId} is not visible in branch ${source.branch.id}`,
        );
      }

      const branch = branchRecordSchema.parse({
        id: this.generateId(),
        worldId: fork.worldId,
        parentBranchId: source.branch.id,
        ...(fork.throughTurnId
          ? { forkedFromTurnId: fork.throughTurnId }
          : {}),
        name: fork.name,
        createdAt: this.now(),
      });
      this.database.prepare(
        `INSERT INTO branches (
          id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        branch.id,
        branch.worldId,
        branch.parentBranchId!,
        branch.forkedFromTurnId ?? null,
        branch.name,
        branch.createdAt,
      );
      this.database.exec("COMMIT");
      return branch;
    } catch (error) {
      try {
        this.database.exec("ROLLBACK");
      } catch {
        // The transaction may already have been rolled back by SQLite.
      }
      throw error;
    }
  }

  forkBeforeTurn(input: ForkBeforeTurnInput): BranchRecord {
    const fork = forkBeforeTurnInputSchema.parse(input);
    if (!this.getWorld(fork.worldId)) {
      throw new Error(`World ${fork.worldId} does not exist`);
    }
    const source = this.loadEffectiveBranchHistory(
      fork.worldId,
      fork.sourceBranchId,
    );
    const targetIndex = source.turns.findIndex(
      (turn) => turn.id === fork.turnId,
    );
    if (targetIndex < 0) {
      throw new Error(
        `Turn ${fork.turnId} is not visible in branch ${source.branch.id}`,
      );
    }

    return this.forkBranch({
      worldId: fork.worldId,
      sourceBranchId: fork.sourceBranchId,
      throughTurnId: source.turns[targetIndex - 1]?.id ?? null,
      name: fork.name,
    });
  }

  commitAcceptedTurn(
    input: AcceptedTurnDraft,
    artifactInput?: TurnArtifactDraft,
  ): CommittedTurn {
    const draft = acceptedTurnDraftSchema.parse(input);
    const artifactDraft = artifactInput === undefined
      ? undefined
      : turnArtifactDraftSchema.parse(artifactInput);
    const visibility = this.loadAcceptedTurnVisibility(draft.branchId);
    if (artifactDraft) {
      this.validateArtifactReferences(draft, artifactDraft, visibility);
    }
    const preparedDraft = this.prepareEntityRoles(draft, visibility);
    const baseResolved = resolveAcceptedTurn(
      preparedDraft,
      visibility,
      {
        generateId: this.generateId,
        now: this.now,
      },
    );
    const roleResolved = this.applyEntityRoles(baseResolved, preparedDraft);
    const artifact = artifactDraft
      ? this.resolveTurnArtifact(artifactDraft, roleResolved)
      : undefined;
    const resolved = committedTurnSchema.parse({
      ...roleResolved,
      ...(artifact ? { artifact } : {}),
    });

    this.database.exec("BEGIN IMMEDIATE");
    try {
      const head = this.readHeadTurn(draft.branchId);
      if (
        (head?.id ?? null) !== draft.expectedHeadTurnId
        || (head?.ordinal ?? 0) + 1 !== resolved.turn.ordinal
      ) {
        throw new Error("Branch head changed while committing accepted turn");
      }

      this.beforeWriteStage("turn");
      this.database.prepare(
        `INSERT INTO turns (
          id, world_id, branch_id, ordinal, player_input, committed_at,
          accepted_operations_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        resolved.turn.id,
        resolved.turn.worldId,
        resolved.turn.branchId,
        resolved.turn.ordinal,
        resolved.turn.playerInput,
        resolved.turn.committedAt,
        JSON.stringify(resolved.turn.acceptedOperations),
      );

      this.beforeWriteStage("events");
      const insertEvent = this.database.prepare(
        `INSERT INTO events (
          id, world_id, branch_id, turn_id, ordinal, summary,
          participant_ids_json, location_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      resolved.events.forEach((event, index) => {
        insertEvent.run(
          event.id,
          event.worldId,
          event.branchId,
          event.turnId,
          index + 1,
          event.summary,
          JSON.stringify(event.participantIds),
          event.locationId ?? null,
        );
      });

      this.beforeWriteStage("entities");
      const insertEntity = this.database.prepare(
        `INSERT INTO entities (
          id, lineage_id, world_id, branch_id, type, role,
          canonical_name, aliases_json, status, description,
          introduced_by_event_id, valid_until_event_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const entity of resolved.entities) {
        insertEntity.run(
          entity.id,
          entity.lineageId,
          entity.worldId,
          entity.branchId,
          entity.type,
          entity.role ?? null,
          entity.canonicalName ?? null,
          JSON.stringify(entity.aliases),
          entity.status,
          entity.description ?? null,
          entity.introducedByEventId,
          entity.validUntilEventId ?? null,
        );
      }

      this.beforeWriteStage("claims");
      const insertClaim = this.database.prepare(
        `INSERT INTO claims (
          id, world_id, branch_id, scope, holder_id,
          subject_entity_ids_json, relation_key, object_json, text, stance,
          confidence, status, visibility, source_event_id,
          learned_by_event_id, disclosed_by_event_id, valid_until_event_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const claim of resolved.claims) {
        insertClaim.run(
          claim.id,
          claim.worldId,
          claim.branchId,
          claim.scope,
          claim.holderId ?? null,
          JSON.stringify(claim.subjectEntityIds),
          claim.relationKey ?? null,
          claim.object === undefined ? null : JSON.stringify(claim.object),
          claim.text,
          claim.stance,
          claim.confidence ?? null,
          claim.status,
          claim.visibility,
          claim.sourceEventId,
          claim.learnedByEventId ?? null,
          claim.disclosedByEventId ?? null,
          claim.validUntilEventId ?? null,
        );
      }

      this.beforeWriteStage("obligations");
      const insertObligation = this.database.prepare(
        `INSERT INTO obligations (
          id, world_id, branch_id, source_event_id,
          participant_entity_ids_json, kind, causal_strength, description,
          salience, trigger_json, prevention_conditions_json, name,
          actor_or_force_id, objective, stage, stages_json,
          advancement_conditions_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const obligation of resolved.obligations) {
        const optionalFields = this.obligationSqlFields(obligation);
        insertObligation.run(
          obligation.id,
          obligation.worldId,
          obligation.branchId,
          obligation.sourceEventId,
          JSON.stringify(obligation.participantEntityIds),
          obligation.kind,
          obligation.causalStrength,
          optionalFields.description,
          optionalFields.salience,
          optionalFields.triggerJson,
          optionalFields.preventionConditionsJson,
          optionalFields.name,
          optionalFields.actorOrForceId,
          optionalFields.objective,
          optionalFields.stage,
          optionalFields.stagesJson,
          optionalFields.advancementConditionsJson,
          obligation.status,
        );
      }

      this.beforeWriteStage("outcome");
      this.database.prepare(
        `INSERT INTO outcomes (
          id, world_id, branch_id, turn_id, attempted_action, resolution,
          enabling_claim_ids_json, obstructing_claim_ids_json,
          resulting_event_ids_json, justification
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        resolved.outcome.id,
        resolved.outcome.worldId,
        resolved.outcome.branchId,
        resolved.outcome.turnId,
        resolved.outcome.attemptedAction,
        resolved.outcome.resolution,
        JSON.stringify(resolved.outcome.enablingClaimIds),
        JSON.stringify(resolved.outcome.obstructingClaimIds),
        JSON.stringify(resolved.outcome.resultingEventIds),
        resolved.outcome.justification,
      );

      this.beforeWriteStage("links");
      const insertLink = this.database.prepare(
        `INSERT INTO event_links (from_event_id, to_event_id, type)
         VALUES (?, ?, ?)`,
      );
      for (const link of resolved.eventLinks) {
        insertLink.run(link.fromEventId, link.toEventId, link.type);
      }

      if (resolved.artifact) {
        this.beforeWriteStage("artifacts");
        this.database.prepare(
          `INSERT INTO turn_artifacts (
            turn_id, narration, implication_dispositions_json,
            context_selection_json, validation_results_json,
            model_attempts_json, prompt_version, repair_count,
            accepted_response_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          resolved.artifact.turnId,
          resolved.artifact.narration,
          JSON.stringify(resolved.artifact.implicationDispositions),
          JSON.stringify(resolved.artifact.contextSelection),
          JSON.stringify(resolved.artifact.validationResults),
          JSON.stringify(resolved.artifact.modelAttempts),
          resolved.artifact.promptVersion,
          resolved.artifact.repairCount,
          JSON.stringify(resolved.artifact.acceptedResponse),
        );
      }

      this.database.exec("COMMIT");
    } catch (error) {
      try {
        this.database.exec("ROLLBACK");
      } catch {
        // The transaction may already have been rolled back by SQLite.
      }
      throw error;
    }

    return resolved;
  }

  getTurnArtifact(turnId: string): TurnArtifactRecord | undefined {
    const row = this.database.prepare(
      `SELECT
        turn_id, narration, implication_dispositions_json,
        context_selection_json, validation_results_json,
        model_attempts_json, prompt_version, repair_count,
        accepted_response_json
       FROM turn_artifacts
       WHERE turn_id = ?`,
    ).get(turnId) as TurnArtifactRow | undefined;
    if (!row) return undefined;

    try {
      return turnArtifactRecordSchema.parse({
        turnId: row.turn_id,
        narration: row.narration,
        implicationDispositions: JSON.parse(
          row.implication_dispositions_json,
        ),
        contextSelection: JSON.parse(row.context_selection_json),
        validationResults: JSON.parse(row.validation_results_json),
        modelAttempts: JSON.parse(row.model_attempts_json),
        promptVersion: row.prompt_version,
        repairCount: row.repair_count,
        acceptedResponse: JSON.parse(row.accepted_response_json),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Corrupt stored turn artifact ${turnId}: ${message}`, {
        cause: error,
      });
    }
  }

  reconstruct(input: {
    worldId: string;
    branchId: string;
    throughTurnId?: string | undefined;
  }): ReconstructedState {
    const world = this.getWorld(input.worldId);
    if (!world) {
      throw new Error(`World ${input.worldId} does not exist`);
    }
    const history = this.loadEffectiveBranchHistory(
      world.id,
      input.branchId,
    );
    let visibleRows = history.turns;
    if (input.throughTurnId !== undefined) {
      const cutoffIndex = history.turns.findIndex(
        (row) => row.id === input.throughTurnId,
      );
      if (cutoffIndex < 0) {
        throw new Error(
          `Turn ${input.throughTurnId} is not visible in branch ${history.branch.id}`,
        );
      }
      visibleRows = history.turns.slice(0, cutoffIndex + 1);
    }

    if (visibleRows.length === 0) {
      return reconstructedStateSchema.parse({
        worldId: world.id,
        branchId: history.branch.id,
        ...(input.throughTurnId
          ? { throughTurnId: input.throughTurnId }
          : {}),
        turns: [],
        entities: [],
        claims: [],
        obligations: [],
        events: [],
        eventLinks: [],
        outcomes: [],
      });
    }

    const storedTurns = visibleRows.map((row) =>
      this.loadStoredAcceptedTurn(row));
    const reconstructed = replayAcceptedTurns(storedTurns, {
      worldId: world.id,
      branchId: history.branch.id,
    });
    return reconstructedStateSchema.parse({
      ...reconstructed,
      ...(input.throughTurnId
        ? { throughTurnId: input.throughTurnId }
        : {}),
    });
  }

  inspectBranch(input: {
    worldId: string;
    branchId: string;
    throughTurnId?: string | undefined;
  }): BranchInspection {
    const world = this.getWorld(input.worldId);
    if (!world) {
      throw new Error(`World ${input.worldId} does not exist`);
    }
    const state = this.reconstruct(input);
    return buildBranchInspection({
      world,
      lineage: this.getBranchLineage(world.id, input.branchId),
      state,
    });
  }

  private bootstrap(database: DatabaseSync): void {
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(schemaSql);
      database.exec("PRAGMA user_version = 2");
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

  private migrateVersionOne(database: DatabaseSync): void {
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(`
        ALTER TABLE entities
          ADD COLUMN role TEXT
          CHECK (role IS NULL OR role = 'player_character');
        ${turnArtifactsSchemaSql}
        PRAGMA user_version = 2;
      `);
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

  private readHeadTurn(branchId: string): HeadTurnRow | undefined {
    return this.database.prepare(
      `SELECT id, ordinal
       FROM turns
       WHERE branch_id = ?
       ORDER BY ordinal DESC
       LIMIT 1`,
    ).get(branchId) as HeadTurnRow | undefined;
  }

  private loadEffectiveBranchHistory(
    worldId: string,
    branchId: string,
    visiting = new Set<string>(),
  ): EffectiveBranchHistory {
    if (visiting.has(branchId)) {
      throw new Error(`Branch lineage contains a cycle at ${branchId}`);
    }

    const branch = this.getBranch(branchId);
    if (!branch) {
      throw new Error(`Branch ${branchId} does not exist`);
    }
    if (branch.worldId !== worldId) {
      throw new Error(
        `Branch ${branch.id} belongs to world ${branch.worldId}, expected ${worldId}`,
      );
    }

    visiting.add(branch.id);
    let lineage: BranchRecord[] = [];
    let inheritedTurns: AcceptedTurnRow[] = [];
    if (branch.parentBranchId) {
      const parent = this.getBranch(branch.parentBranchId);
      if (!parent) {
        throw new Error(
          `Parent branch ${branch.parentBranchId} does not exist`,
        );
      }
      if (parent.worldId !== worldId) {
        throw new Error(
          `Parent branch ${parent.id} belongs to world ${parent.worldId}, expected ${worldId}`,
        );
      }
      const parentHistory = this.loadEffectiveBranchHistory(
        worldId,
        parent.id,
        visiting,
      );
      lineage = parentHistory.lineage;
      if (branch.forkedFromTurnId) {
        const cutoffIndex = parentHistory.turns.findIndex(
          (turn) => turn.id === branch.forkedFromTurnId,
        );
        if (cutoffIndex < 0) {
          throw new Error(
            `Fork turn ${branch.forkedFromTurnId} is not visible in parent branch ${parent.id}`,
          );
        }
        inheritedTurns = parentHistory.turns.slice(0, cutoffIndex + 1);
      }
    } else if (branch.forkedFromTurnId) {
      throw new Error(
        `Branch ${branch.id} has a fork turn but no parent branch`,
      );
    }

    const localTurns = this.database.prepare(
      `SELECT
        id, world_id, branch_id, ordinal, player_input, committed_at,
        accepted_operations_json
       FROM turns
       WHERE branch_id = ?
       ORDER BY ordinal`,
    ).all(branch.id) as unknown as AcceptedTurnRow[];
    const mismatchedTurn = localTurns.find((turn) =>
      turn.world_id !== worldId || turn.branch_id !== branch.id);
    if (mismatchedTurn) {
      throw new Error(
        `Turn ${mismatchedTurn.id} does not belong to ${worldId}/${branch.id}`,
      );
    }

    visiting.delete(branch.id);
    return {
      branch,
      lineage: [...lineage, branch],
      turns: [...inheritedTurns, ...localTurns],
    };
  }

  private loadAcceptedTurnVisibility(branchId: string): CommitVisibility {
    const branch = this.getBranch(branchId);
    const head = this.readHeadTurn(branchId);
    const effectiveTurns = branch
      ? this.loadEffectiveBranchHistory(branch.worldId, branch.id).turns.map(
        (turn) => this.loadStoredAcceptedTurn(turn),
      )
      : [];
    if (branch && effectiveTurns.length > 0) {
      replayAcceptedTurns(effectiveTurns, {
        worldId: branch.worldId,
        branchId: branch.id,
      });
    }
    const entities = new Map<string, CommitVisibleEntity>();
    const claims = new Set<string>();
    const obligations = new Map<string, VisibleObligationRow>();
    const events = new Set<string>();
    for (const stored of effectiveTurns) {
      stored.events.forEach((event) => events.add(event.id));
      for (const operation of stored.turn.acceptedOperations) {
        switch (operation.kind) {
          case "put_entity":
            entities.set(operation.entity.id, {
              id: operation.entity.id,
              lineageId: operation.entity.lineageId,
              type: operation.entity.type,
              ...(operation.entity.role
                ? { role: operation.entity.role }
                : {}),
            });
            break;
          case "put_claim":
            claims.add(operation.claim.id);
            break;
          case "put_obligation":
            obligations.set(operation.obligation.id, {
              id: operation.obligation.id,
              kind: operation.obligation.kind,
            });
            break;
          case "transition_claim":
          case "transition_obligation":
            break;
        }
      }
    }

    return {
      branch,
      headTurnId: head?.id ?? null,
      nextOrdinal: (head?.ordinal ?? 0) + 1,
      entities,
      claims,
      obligations,
      events,
    };
  }

  private validateArtifactReferences(
    draft: AcceptedTurnDraft,
    artifact: TurnArtifactDraft,
    visibility: CommitVisibility,
  ): void {
    const claimKeys = new Set(draft.claims.map(({ key }) => key));
    const entityKeys = new Set(draft.entities.map(({ key }) => key));
    const validateReference = (
      reference: { source: "draft"; key: string } | {
        source: "existing";
        id: string;
      },
      draftKeys: Set<string>,
      visibleIds: { has(id: string): boolean },
      kind: "claim" | "entity",
    ) => {
      if (reference.source === "draft") {
        if (!draftKeys.has(reference.key)) {
          throw new Error(
            `Artifact ${kind} reference ${reference.key} is not declared by the accepted turn draft`,
          );
        }
      } else if (!visibleIds.has(reference.id)) {
        throw new Error(
          `Artifact ${kind} reference ${reference.id} is not visible on the target branch`,
        );
      }
    };

    for (const disposition of artifact.implicationDispositions) {
      if (disposition.claim) {
        validateReference(
          disposition.claim,
          claimKeys,
          visibility.claims,
          "claim",
        );
      }
      if (disposition.entity) {
        validateReference(
          disposition.entity,
          entityKeys,
          visibility.entities,
          "entity",
        );
      }
      for (const evidenceClaim of disposition.evidenceClaims) {
        validateReference(
          evidenceClaim,
          claimKeys,
          visibility.claims,
          "claim",
        );
      }
    }
  }

  private prepareEntityRoles(
    draft: AcceptedTurnDraft,
    visibility: CommitVisibility,
  ): AcceptedTurnDraft {
    const visiblePlayerLineages = new Set(
      [...visibility.entities.values()]
        .filter(({ role }) => role === "player_character")
        .map(({ lineageId }) => lineageId),
    );
    if (visiblePlayerLineages.size > 1) {
      throw new Error(
        "Effective branch history contains more than one player-character lineage",
      );
    }
    const visiblePlayerLineage = visiblePlayerLineages.values().next()
      .value as string | undefined;
    const requestedPlayerLineages = new Set<string>();
    for (const entity of draft.entities) {
      if (entity.role !== "player_character") continue;
      if (entity.lineage.source === "new") {
        requestedPlayerLineages.add(`draft:${entity.key}`);
        continue;
      }
      const visibleEntity = visibility.entities.get(entity.lineage.entityId);
      if (!visibleEntity) {
        throw new Error(
          `Reference ${entity.lineage.entityId} is not a visible entity for lineage overlay`,
        );
      }
      requestedPlayerLineages.add(visibleEntity.lineageId);
    }
    if (requestedPlayerLineages.size > 1) {
      throw new Error(
        "An accepted turn cannot assign the player role to multiple lineages",
      );
    }
    const requestedPlayerLineage = requestedPlayerLineages.values().next()
      .value as string | undefined;
    if (
      visiblePlayerLineage
      && requestedPlayerLineage
      && requestedPlayerLineage !== visiblePlayerLineage
    ) {
      throw new Error(
        "A different player lineage is already visible on the target branch",
      );
    }

    return acceptedTurnDraftSchema.parse({
      ...draft,
      entities: draft.entities.map((entity) => {
        if (
          entity.lineage.source === "existing"
          && visibility.entities.get(entity.lineage.entityId)?.lineageId
            === visiblePlayerLineage
        ) {
          return { ...entity, role: "player_character" };
        }
        return entity;
      }),
    });
  }

  private applyEntityRoles(
    resolved: CommittedTurn,
    draft: AcceptedTurnDraft,
  ): CommittedTurn {
    const roleByEntityId = new Map<string, EntityRole>();
    for (const entity of draft.entities) {
      if (entity.role) {
        roleByEntityId.set(
          resolved.keyMaps.entities[entity.key]!,
          entity.role,
        );
      }
    }
    if (roleByEntityId.size === 0) return resolved;

    const addRole = <T extends { id: string }>(entity: T): T =>
      roleByEntityId.has(entity.id)
        ? { ...entity, role: roleByEntityId.get(entity.id)! }
        : entity;
    return committedTurnSchema.parse({
      ...resolved,
      entities: resolved.entities.map(addRole),
      turn: {
        ...resolved.turn,
        acceptedOperations: resolved.turn.acceptedOperations.map((operation) =>
          operation.kind === "put_entity"
            ? { ...operation, entity: addRole(operation.entity) }
            : operation),
      },
    });
  }

  private resolveTurnArtifact(
    draft: TurnArtifactDraft,
    committed: CommittedTurn,
  ): TurnArtifactRecord {
    const resolveReference = (
      reference: { source: "draft"; key: string } | {
        source: "existing";
        id: string;
      },
      keyMap: Record<string, string>,
    ) => reference.source === "existing"
      ? reference.id
      : keyMap[reference.key]!;

    return turnArtifactRecordSchema.parse({
      turnId: committed.turn.id,
      narration: draft.narration,
      implicationDispositions: draft.implicationDispositions.map(
        (disposition) => ({
          text: disposition.text,
          disposition: disposition.disposition,
          reason: disposition.reason,
          ...(disposition.claim
            ? {
                claimId: resolveReference(
                  disposition.claim,
                  committed.keyMaps.claims,
                ),
              }
            : {}),
          ...(disposition.entity
            ? {
                entityId: resolveReference(
                  disposition.entity,
                  committed.keyMaps.entities,
                ),
              }
            : {}),
          evidenceClaimIds: disposition.evidenceClaims.map((reference) =>
            resolveReference(reference, committed.keyMaps.claims)),
        }),
      ),
      contextSelection: draft.contextSelection,
      validationResults: draft.validationResults,
      modelAttempts: draft.modelAttempts,
      promptVersion: draft.promptVersion,
      repairCount: draft.repairCount,
      acceptedResponse: draft.acceptedResponse,
    });
  }

  private loadStoredAcceptedTurn(row: AcceptedTurnRow): StoredAcceptedTurn {
    return this.parseStoredTurn(row.id, () => {
      const turn = acceptedTurnRecordSchema.parse({
        id: row.id,
        worldId: row.world_id,
        branchId: row.branch_id,
        ordinal: row.ordinal,
        playerInput: row.player_input,
        committedAt: row.committed_at,
        acceptedOperations: JSON.parse(row.accepted_operations_json),
      });
      const eventRows = this.database.prepare(
        `SELECT
          id, world_id, branch_id, turn_id, ordinal, summary,
          participant_ids_json, location_id
         FROM events
         WHERE turn_id = ?
         ORDER BY ordinal`,
      ).all(turn.id) as unknown as EventRow[];
      const events = eventRows.map((event) => eventRecordSchema.parse({
        id: event.id,
        worldId: event.world_id,
        branchId: event.branch_id,
        turnId: event.turn_id,
        summary: event.summary,
        participantIds: JSON.parse(event.participant_ids_json),
        ...(event.location_id ? { locationId: event.location_id } : {}),
      }));
      const outcomeRow = this.database.prepare(
        `SELECT
          id, world_id, branch_id, turn_id, attempted_action, resolution,
          enabling_claim_ids_json, obstructing_claim_ids_json,
          resulting_event_ids_json, justification
         FROM outcomes
         WHERE turn_id = ?`,
      ).get(turn.id) as OutcomeRow | undefined;
      if (!outcomeRow) {
        throw new Error("Accepted turn has no outcome");
      }
      const outcome = outcomeRecordSchema.parse({
        id: outcomeRow.id,
        worldId: outcomeRow.world_id,
        branchId: outcomeRow.branch_id,
        turnId: outcomeRow.turn_id,
        attemptedAction: outcomeRow.attempted_action,
        resolution: outcomeRow.resolution,
        enablingClaimIds: JSON.parse(outcomeRow.enabling_claim_ids_json),
        obstructingClaimIds: JSON.parse(
          outcomeRow.obstructing_claim_ids_json,
        ),
        resultingEventIds: JSON.parse(outcomeRow.resulting_event_ids_json),
        justification: outcomeRow.justification,
      });
      const linkRows = this.database.prepare(
        `SELECT
          event_links.from_event_id,
          event_links.to_event_id,
          event_links.type
         FROM event_links
         JOIN events explained
           ON explained.id = event_links.from_event_id
         LEFT JOIN events cause
           ON cause.id = event_links.to_event_id
         LEFT JOIN turns cause_turn
           ON cause_turn.id = cause.turn_id
         WHERE explained.turn_id = ?
         ORDER BY
           explained.ordinal,
           cause_turn.ordinal,
           cause.ordinal,
           event_links.type`,
      ).all(turn.id) as unknown as EventLinkRow[];
      const eventLinks = linkRows.map((link) => eventLinkRecordSchema.parse({
        fromEventId: link.from_event_id,
        toEventId: link.to_event_id,
        type: link.type,
      }));

      return {
        turn,
        events,
        eventLinks,
        outcome,
      };
    });
  }

  private parseStoredTurn<T>(turnId: string, parse: () => T): T {
    try {
      return parse();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Corrupt stored turn ${turnId}: ${message}`, {
        cause: error,
      });
    }
  }

  private obligationSqlFields(obligation: ObligationRecord): {
    description: string | null;
    salience: string | null;
    triggerJson: string | null;
    preventionConditionsJson: string | null;
    name: string | null;
    actorOrForceId: string | null;
    objective: string | null;
    stage: number | null;
    stagesJson: string | null;
    advancementConditionsJson: string | null;
  } {
    switch (obligation.kind) {
      case "thread":
        return {
          description: obligation.description,
          salience: obligation.salience,
          triggerJson: null,
          preventionConditionsJson: null,
          name: null,
          actorOrForceId: null,
          objective: null,
          stage: null,
          stagesJson: null,
          advancementConditionsJson: null,
        };
      case "scheduled_effect":
        return {
          description: obligation.description,
          salience: null,
          triggerJson: JSON.stringify(obligation.trigger),
          preventionConditionsJson: JSON.stringify(
            obligation.preventionConditions,
          ),
          name: null,
          actorOrForceId: null,
          objective: null,
          stage: null,
          stagesJson: null,
          advancementConditionsJson: null,
        };
      case "pressure":
        return {
          description: null,
          salience: null,
          triggerJson: null,
          preventionConditionsJson: JSON.stringify(
            obligation.preventionConditions,
          ),
          name: obligation.name,
          actorOrForceId: obligation.actorOrForceId ?? null,
          objective: obligation.objective,
          stage: obligation.stage,
          stagesJson: JSON.stringify(obligation.stages),
          advancementConditionsJson: JSON.stringify(
            obligation.advancementConditions,
          ),
        };
    }
  }

  private parseWorld(row: WorldRow): WorldRecord {
    return worldRecordSchema.parse({
      id: row.id,
      seedId: row.seed_id,
      seedVersion: row.seed_version,
      title: row.title,
      createdAt: row.created_at,
    });
  }

  private parseBranch(row: BranchRow): BranchRecord {
    return branchRecordSchema.parse({
      id: row.id,
      worldId: row.world_id,
      ...(row.parent_branch_id ? { parentBranchId: row.parent_branch_id } : {}),
      ...(row.forked_from_turn_id ? { forkedFromTurnId: row.forked_from_turn_id } : {}),
      name: row.name,
      createdAt: row.created_at,
    });
  }
}
