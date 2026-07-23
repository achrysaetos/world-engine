import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { acceptedOperationSchema } from "../../src/kernel/schemas.js";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";
import type {
  AcceptedTurnDraft,
  TurnArtifactDraft,
} from "../../src/kernel/types.js";

const timestamp = "2026-07-23T00:00:00.000Z";

const createDatabasePath = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "world-ledger-commit-"));
  return join(directory, "ledger.sqlite");
};

const createDraft = (
  worldId: string,
  branchId: string,
  expectedHeadTurnId: string | null = null,
): AcceptedTurnDraft => ({
  worldId,
  branchId,
  expectedHeadTurnId,
  playerInput: "I open the archive compartment.",
  entities: [{
    key: "brass-key",
    lineage: { source: "new" },
    type: "object",
    canonicalName: "Brass archive key",
    aliases: ["brass key"],
    status: "materialized",
    description: "A heavy key found inside the opened compartment.",
    introducedByEventKey: "compartment-opened",
  }],
  claims: [{
    key: "compartment-is-open",
    scope: "world",
    subjectEntities: [{ source: "draft", key: "brass-key" }],
    relationKey: "compartment_state",
    object: "open",
    text: "The archive compartment is open.",
    stance: "accepts",
    confidence: "certain",
    status: "confirmed",
    visibility: "player_known",
    sourceEvent: { source: "draft", key: "compartment-opened" },
  }],
  obligations: [{
    key: "trace-key-owner",
    kind: "thread",
    causalStrength: "optional",
    description: "The key's former owner may be worth tracing.",
    salience: "medium",
    status: "open",
    sourceEvent: { source: "draft", key: "compartment-opened" },
    participantEntities: [{ source: "draft", key: "brass-key" }],
  }],
  events: [{
    key: "compartment-opened",
    summary: "The archive compartment opens.",
    participantEntities: [{ source: "draft", key: "brass-key" }],
  }],
  eventLinks: [],
  outcome: {
    attemptedAction: "Open the archive compartment.",
    resolution: "succeeds",
    enablingClaims: [{ source: "draft", key: "compartment-is-open" }],
    obstructingClaims: [],
    resultingEvents: [{ source: "draft", key: "compartment-opened" }],
    justification: "The latch yields to steady pressure.",
  },
  claimTransitions: [],
  obligationTransitions: [],
});

const createLedger = (
  path: string,
  beforeWriteStage?: (
    stage:
      | "turn"
      | "events"
      | "entities"
      | "claims"
      | "obligations"
      | "outcome"
      | "links"
      | "artifacts",
  ) => void,
) => {
  let generatedIds = 0;
  const ledger = new SqliteWorldLedger(path, {
    now: () => timestamp,
    generateId: () => `generated-${++generatedIds}`,
    ...(beforeWriteStage ? { beforeWriteStage } : {}),
  });
  return {
    ledger,
    generatedIdCount: () => generatedIds,
  };
};

const createWorld = (ledger: SqliteWorldLedger) => ledger.createWorld({
  seedId: "salt-archive",
  seedVersion: 1,
  title: "The Salt Archive",
  rootBranchName: "main",
});

const createArtifactDraft = (): TurnArtifactDraft => ({
  narration: "The compartment opens, revealing a brass key.",
  implicationDispositions: [{
    text: "The compartment contains a brass key.",
    disposition: "stub_entity",
    reason: "The action established a new object without further history.",
    claim: { source: "draft", key: "compartment-is-open" },
    entity: { source: "draft", key: "brass-key" },
    evidenceClaims: [{
      source: "draft",
      key: "compartment-is-open",
    }],
  }],
  contextSelection: {
    strategy: "full_compact_state_m3",
    included: [{
      kind: "seed",
      id: "salt-archive@1",
      reason: "The authored seed establishes the archive.",
    }],
    omitted: [],
    estimatedInputTokens: 1200,
  },
  validationResults: [{
    tier: "hard_structural",
    code: "accepted_turn_valid",
    status: "passed",
    message: "The accepted turn satisfies the kernel contract.",
  }],
  modelAttempts: [{
    provider: "openai",
    model: "gpt-5",
    latencyMs: 125,
    inputTokens: 800,
    outputTokens: 240,
    responseId: "response-1",
  }],
  promptVersion: 1,
  repairCount: 0,
  acceptedResponse: {
    narration: "The compartment opens, revealing a brass key.",
  },
});

const readDatabase = <T>(path: string, read: (database: DatabaseSync) => T): T => {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    return read(database);
  } finally {
    database.close();
  }
};

const tableCounts = (path: string) => readDatabase(path, (database) =>
  Object.fromEntries([
    "turns",
    "events",
    "entities",
    "claims",
    "obligations",
    "outcomes",
    "event_links",
  ].map((table) => [
    table,
    (database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count,
  ])));

const insertBranch = (
  path: string,
  branch: {
    id: string;
    worldId: string;
    name: string;
    parentBranchId?: string;
    forkedFromTurnId?: string;
  },
) => {
  const database = new DatabaseSync(path);
  try {
    database.exec("PRAGMA foreign_keys = ON");
    database.prepare(
      `INSERT INTO branches (
        id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      branch.id,
      branch.worldId,
      branch.parentBranchId ?? null,
      branch.forkedFromTurnId ?? null,
      branch.name,
      timestamp,
    );
  } finally {
    database.close();
  }
};

describe("SqliteWorldLedger.commitAcceptedTurn", () => {
  it("assigns permanent IDs and commits complete turns with branch-local ordinals", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const first = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
    );

    expect(first.keyMaps).toEqual({
      events: { "compartment-opened": first.events[0]!.id },
      entities: { "brass-key": first.entities[0]!.id },
      claims: { "compartment-is-open": first.claims[0]!.id },
      obligations: { "trace-key-owner": first.obligations[0]!.id },
    });
    expect(Object.values(first.keyMaps).flatMap(Object.values)).not.toContain(
      "compartment-opened",
    );
    expect(first.turn).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      ordinal: 1,
      playerInput: "I open the archive compartment.",
      committedAt: timestamp,
    });
    expect(first.outcome).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      turnId: first.turn.id,
      resultingEventIds: [first.events[0]!.id],
    });
    expect(first.events[0]).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      turnId: first.turn.id,
    });
    expect(first.entities[0]).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      introducedByEventId: first.events[0]!.id,
    });
    expect(first.claims[0]).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      sourceEventId: first.events[0]!.id,
    });
    expect(first.obligations[0]).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      sourceEventId: first.events[0]!.id,
    });
    expect(first.turn.acceptedOperations.map((operation) => operation.kind)).toEqual([
      "put_entity",
      "put_claim",
      "put_obligation",
    ]);
    expect(first.artifact).toBeUndefined();
    expect(ledger.getTurnArtifact(first.turn.id)).toBeUndefined();

    const stored = readDatabase(path, (database) => ({
      operationsJson: (
        database.prepare(
          "SELECT accepted_operations_json FROM turns WHERE id = ?",
        ).get(first.turn.id) as { accepted_operations_json: string }
      ).accepted_operations_json,
      outcomeCount: (
        database.prepare("SELECT COUNT(*) AS count FROM outcomes WHERE turn_id = ?")
          .get(first.turn.id) as { count: number }
      ).count,
    }));
    expect(JSON.parse(stored.operationsJson)).toEqual(first.turn.acceptedOperations);
    expect(JSON.parse(stored.operationsJson)).toSatisfy((operations: unknown[]) =>
      operations.every((operation) => acceptedOperationSchema.safeParse(operation).success));
    expect(stored.outcomeCount).toBe(1);

    const secondDraft = createDraft(
      created.world.id,
      created.rootBranch.id,
      first.turn.id,
    );
    secondDraft.entities[0]!.lineage = {
      source: "existing",
      entityId: first.entities[0]!.id,
    };
    secondDraft.eventLinks = [{
      fromEvent: { source: "draft", key: "compartment-opened" },
      toEvent: { source: "existing", id: first.events[0]!.id },
      type: "enabled_by",
    }];
    secondDraft.claimTransitions = [{
      claim: { source: "existing", id: first.claims[0]!.id },
      status: "invalidated",
      causedByEvent: { source: "draft", key: "compartment-opened" },
    }];
    secondDraft.obligationTransitions = [{
      obligation: { source: "existing", id: first.obligations[0]!.id },
      status: "resolved",
      causedByEvent: { source: "draft", key: "compartment-opened" },
    }];

    const second = ledger.commitAcceptedTurn(secondDraft);

    expect(second.turn.ordinal).toBe(2);
    expect(second.entities[0]!.lineageId).toBe(first.entities[0]!.lineageId);
    expect(second.eventLinks).toEqual([{
      fromEventId: second.events[0]!.id,
      toEventId: first.events[0]!.id,
      type: "enabled_by",
    }]);
    expect(second.turn.acceptedOperations).toContainEqual({
      kind: "transition_claim",
      claimId: first.claims[0]!.id,
      status: "invalidated",
      causedByEventId: second.events[0]!.id,
      validUntilEventId: second.events[0]!.id,
    });
    expect(second.turn.acceptedOperations).toContainEqual({
      kind: "transition_obligation",
      obligationId: first.obligations[0]!.id,
      status: "resolved",
      causedByEventId: second.events[0]!.id,
    });

    ledger.close();
  });

  it("rejects a stale expected head", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    ledger.commitAcceptedTurn(createDraft(created.world.id, created.rootBranch.id));

    expect(() => ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id, null),
    )).toThrow(/head/i);
    expect(tableCounts(path).turns).toBe(1);

    ledger.close();
  });

  it("rejects missing, sibling, raw-lineage, and descendant entity references", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const mainTurn = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
    );
    insertBranch(path, {
      id: "sibling",
      worldId: created.world.id,
      name: "sibling",
    });
    insertBranch(path, {
      id: "descendant",
      worldId: created.world.id,
      name: "descendant",
      parentBranchId: created.rootBranch.id,
      forkedFromTurnId: mainTurn.turn.id,
    });
    const siblingTurn = ledger.commitAcceptedTurn(
      createDraft(created.world.id, "sibling"),
    );
    const descendantTurn = ledger.commitAcceptedTurn(
      createDraft(created.world.id, "descendant"),
    );
    const head = mainTurn.turn.id;

    const attempts = [
      "missing-entity",
      siblingTurn.entities[0]!.id,
      siblingTurn.entities[0]!.lineageId,
      descendantTurn.entities[0]!.id,
    ];
    for (const entityId of attempts) {
      const draft = createDraft(created.world.id, created.rootBranch.id, head);
      draft.entities[0]!.lineage = { source: "existing", entityId };
      expect(() => ledger.commitAcceptedTurn(draft)).toThrow(/visible entity/i);
    }

    const siblingReference = createDraft(
      created.world.id,
      created.rootBranch.id,
      head,
    );
    siblingReference.claims[0]!.subjectEntities = [{
      source: "existing",
      id: siblingTurn.entities[0]!.id,
    }];
    expect(() => ledger.commitAcceptedTurn(siblingReference)).toThrow(/visible entity/i);
    expect(tableCounts(path).turns).toBe(3);

    ledger.close();
  });

  it("rejects a visible current-branch lineage ID when no entity row is cited", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const mainTurn = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
    );
    const draft = createDraft(
      created.world.id,
      created.rootBranch.id,
      mainTurn.turn.id,
    );
    draft.entities[0]!.lineage = {
      source: "existing",
      entityId: mainTurn.entities[0]!.lineageId,
    };

    expect(() => ledger.commitAcceptedTurn(draft)).toThrow(/visible entity/i);
    expect(tableCounts(path)).toEqual({
      turns: 1,
      events: 1,
      entities: 1,
      claims: 1,
      obligations: 1,
      outcomes: 1,
      event_links: 0,
    });

    ledger.close();
  });

  it("allocates no IDs and commits nothing for duplicate or dangling references", () => {
    const path = createDatabasePath();
    const { ledger, generatedIdCount } = createLedger(path);
    const created = createWorld(ledger);
    expect(generatedIdCount()).toBe(2);

    const duplicate = createDraft(created.world.id, created.rootBranch.id);
    duplicate.events.push({ ...duplicate.events[0]! });
    expect(() => ledger.commitAcceptedTurn(duplicate)).toThrow();
    expect(generatedIdCount()).toBe(2);

    const dangling = createDraft(created.world.id, created.rootBranch.id);
    dangling.claims[0]!.subjectEntities = [{
      source: "existing",
      id: "missing-entity",
    }];
    expect(() => ledger.commitAcceptedTurn(dangling)).toThrow(/visible entity/i);
    expect(generatedIdCount()).toBe(2);
    expect(tableCounts(path)).toEqual({
      turns: 0,
      events: 0,
      entities: 0,
      claims: 0,
      obligations: 0,
      outcomes: 0,
      event_links: 0,
    });

    ledger.close();
  });

  it("refuses to allocate or write on top of corrupt effective history", () => {
    const path = createDatabasePath();
    const { ledger, generatedIdCount } = createLedger(path);
    const created = createWorld(ledger);
    const first = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
    );
    const allocatedBeforeAttempt = generatedIdCount();
    const countsBeforeAttempt = tableCounts(path);
    const operations = structuredClone(first.turn.acceptedOperations);
    const entityOperation = operations.find(({ kind }) =>
      kind === "put_entity");
    if (!entityOperation || entityOperation.kind !== "put_entity") {
      throw new Error("Expected the fixture to create an entity");
    }
    entityOperation.entity.introducedByEventId = "missing-event";
    const database = new DatabaseSync(path);
    database.prepare(
      "UPDATE turns SET accepted_operations_json = ? WHERE id = ?",
    ).run(JSON.stringify(operations), first.turn.id);
    database.close();

    expect(() => ledger.commitAcceptedTurn(createDraft(
      created.world.id,
      created.rootBranch.id,
      first.turn.id,
    ))).toThrow(
      new RegExp(`Corrupt stored turn ${first.turn.id}.*introducedByEventId`, "i"),
    );
    expect(generatedIdCount()).toBe(allocatedBeforeAttempt);
    expect(tableCounts(path)).toEqual(countsBeforeAttempt);

    ledger.close();
  });

  it("rolls back all writes when duplicate links violate storage constraints", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const draft = createDraft(created.world.id, created.rootBranch.id);
    draft.events.unshift({
      key: "latch-released",
      summary: "The compartment latch releases.",
      participantEntities: [],
    });
    const link = {
      fromEvent: { source: "draft" as const, key: "compartment-opened" },
      toEvent: { source: "draft" as const, key: "latch-released" },
      type: "caused_by" as const,
    };
    draft.eventLinks = [link, structuredClone(link)];

    expect(() => ledger.commitAcceptedTurn(draft)).toThrow(
      /UNIQUE constraint failed: event_links/,
    );
    expect(tableCounts(path)).toEqual({
      turns: 0,
      events: 0,
      entities: 0,
      claims: 0,
      obligations: 0,
      outcomes: 0,
      event_links: 0,
    });

    ledger.close();
  });

  it("rejects transitions without a visible causal event before allocating IDs", () => {
    const path = createDatabasePath();
    const { ledger, generatedIdCount } = createLedger(path);
    const created = createWorld(ledger);
    const first = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
    );
    const allocatedBeforeAttempt = generatedIdCount();
    const draft = createDraft(
      created.world.id,
      created.rootBranch.id,
      first.turn.id,
    );
    draft.claimTransitions = [{
      claim: { source: "existing", id: first.claims[0]!.id },
      status: "invalidated",
      causedByEvent: { source: "existing", id: "missing-event" },
    }];

    expect(() => ledger.commitAcceptedTurn(draft)).toThrow(/visible event/i);
    expect(generatedIdCount()).toBe(allocatedBeforeAttempt);
    expect(tableCounts(path).turns).toBe(1);

    ledger.close();
  });

  it("rejects causal links to later events before allocating IDs", () => {
    const path = createDatabasePath();
    const { ledger, generatedIdCount } = createLedger(path);
    const created = createWorld(ledger);
    const draft = createDraft(created.world.id, created.rootBranch.id);
    draft.events.push({
      key: "later-event",
      summary: "A later event occurs.",
      participantEntities: [],
    });
    draft.eventLinks = [{
      fromEvent: { source: "draft", key: "compartment-opened" },
      toEvent: { source: "draft", key: "later-event" },
      type: "caused_by",
    }];

    expect(() => ledger.commitAcceptedTurn(draft)).toThrow(/before/i);
    expect(generatedIdCount()).toBe(2);
    expect(tableCounts(path).turns).toBe(0);

    ledger.close();
  });

  it("rolls back every earlier insert when the final links stage fails", () => {
    const path = createDatabasePath();
    let failLinks = false;
    const injectedFailure = new Error("injected links failure");
    const { ledger } = createLedger(path, (stage) => {
      if (failLinks && stage === "links") throw injectedFailure;
    });
    const created = createWorld(ledger);
    const draft = createDraft(created.world.id, created.rootBranch.id);
    draft.events.unshift({
      key: "latch-released",
      summary: "The compartment latch releases.",
      participantEntities: [],
    });
    draft.eventLinks = [{
      fromEvent: { source: "draft", key: "compartment-opened" },
      toEvent: { source: "draft", key: "latch-released" },
      type: "caused_by",
    }];
    failLinks = true;

    expect(() => ledger.commitAcceptedTurn(draft)).toThrow(injectedFailure);
    expect(tableCounts(path)).toEqual({
      turns: 0,
      events: 0,
      entities: 0,
      claims: 0,
      obligations: 0,
      outcomes: 0,
      event_links: 0,
    });

    ledger.close();
  });

  it("resolves, persists, returns, and reads model-resolved turn artifacts", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const artifactDraft = createArtifactDraft();

    const committed = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
      artifactDraft,
    );
    const expectedArtifact = {
      turnId: committed.turn.id,
      ...artifactDraft,
      implicationDispositions: [{
        text: artifactDraft.implicationDispositions[0]!.text,
        disposition: artifactDraft.implicationDispositions[0]!.disposition,
        reason: artifactDraft.implicationDispositions[0]!.reason,
        claimId: committed.claims[0]!.id,
        entityId: committed.entities[0]!.id,
        evidenceClaimIds: [committed.claims[0]!.id],
      }],
    };

    expect(committed.artifact).toEqual(expectedArtifact);
    expect(ledger.getTurnArtifact(committed.turn.id)).toEqual(expectedArtifact);
    expect(committed.turn.acceptedOperations).not.toContainEqual(
      expect.objectContaining({ kind: "put_artifact" }),
    );
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    })).not.toHaveProperty("artifacts");

    ledger.close();
  });

  it("validates decoded artifact JSON payloads when reading", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const committed = ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
      createArtifactDraft(),
    );
    ledger.close();

    const typedJsonColumns = [
      "implication_dispositions_json",
      "context_selection_json",
      "validation_results_json",
      "model_attempts_json",
    ] as const;
    for (const column of typedJsonColumns) {
      const database = new DatabaseSync(path);
      const original = (
        database.prepare(
          `SELECT ${column} AS value FROM turn_artifacts WHERE turn_id = ?`,
        ).get(committed.turn.id) as { value: string }
      ).value;
      database.prepare(
        `UPDATE turn_artifacts SET ${column} = ? WHERE turn_id = ?`,
      ).run("{}", committed.turn.id);
      database.close();

      const corrupted = new SqliteWorldLedger(path);
      expect(() => corrupted.getTurnArtifact(committed.turn.id)).toThrow(
        /corrupt stored turn artifact/i,
      );
      corrupted.close();

      const restore = new DatabaseSync(path);
      restore.prepare(
        `UPDATE turn_artifacts SET ${column} = ? WHERE turn_id = ?`,
      ).run(original, committed.turn.id);
      restore.close();
    }

    const reopened = new SqliteWorldLedger(path);
    expect(reopened.getTurnArtifact(committed.turn.id)?.acceptedResponse).toEqual({
      narration: "The compartment opens, revealing a brass key.",
    });
    reopened.close();
  });

  it("rolls back all turn data when the artifacts write stage fails", () => {
    const path = createDatabasePath();
    let failArtifacts = false;
    const injectedFailure = new Error("injected artifacts failure");
    const { ledger } = createLedger(path, (stage) => {
      if (failArtifacts && stage === "artifacts") throw injectedFailure;
    });
    const created = createWorld(ledger);
    const draft = createDraft(created.world.id, created.rootBranch.id);
    draft.events.unshift({
      key: "latch-released",
      summary: "The compartment latch releases.",
      participantEntities: [],
    });
    draft.eventLinks = [{
      fromEvent: { source: "draft", key: "compartment-opened" },
      toEvent: { source: "draft", key: "latch-released" },
      type: "caused_by",
    }];
    failArtifacts = true;

    expect(() => ledger.commitAcceptedTurn(
      draft,
      createArtifactDraft(),
    )).toThrow(injectedFailure);
    expect(tableCounts(path)).toEqual({
      turns: 0,
      events: 0,
      entities: 0,
      claims: 0,
      obligations: 0,
      outcomes: 0,
      event_links: 0,
    });
    expect(readDatabase(path, (database) =>
      database.prepare(
        "SELECT COUNT(*) AS count FROM turn_artifacts",
      ).get())).toEqual({ count: 0 });

    ledger.close();
  });

  it("rejects dangling artifact references before allocating permanent IDs", () => {
    const path = createDatabasePath();
    const { ledger, generatedIdCount } = createLedger(path);
    const created = createWorld(ledger);
    const artifact = createArtifactDraft();
    artifact.implicationDispositions[0]!.claim = {
      source: "draft",
      key: "missing-claim",
    };
    expect(generatedIdCount()).toBe(2);

    expect(() => ledger.commitAcceptedTurn(
      createDraft(created.world.id, created.rootBranch.id),
      artifact,
    )).toThrow(/artifact.*claim|claim.*artifact/i);
    expect(generatedIdCount()).toBe(2);
    expect(tableCounts(path).turns).toBe(0);
    expect(readDatabase(path, (database) =>
      database.prepare(
        "SELECT COUNT(*) AS count FROM turn_artifacts",
      ).get())).toEqual({ count: 0 });

    ledger.close();
  });

  it("rejects a missing role overlay before allocating permanent IDs", () => {
    const path = createDatabasePath();
    const { ledger, generatedIdCount } = createLedger(path);
    const created = createWorld(ledger);
    const draft = createDraft(created.world.id, created.rootBranch.id);
    draft.entities[0]!.lineage = {
      source: "existing",
      entityId: "missing-entity",
    };
    draft.entities[0]!.role = "player_character";
    const allocatedBeforeAttempt = generatedIdCount();
    let thrown: unknown;

    try {
      ledger.commitAcceptedTurn(draft);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(TypeError);
    expect((thrown as Error).message).toBe(
      "Reference missing-entity is not a visible entity for lineage overlay",
    );
    expect(generatedIdCount()).toBe(allocatedBeforeAttempt);
    expect(tableCounts(path).turns).toBe(0);

    ledger.close();
  });

  it("enforces one visible player lineage and preserves its role on overlays", () => {
    const path = createDatabasePath();
    const { ledger } = createLedger(path);
    const created = createWorld(ledger);
    const firstDraft = createDraft(created.world.id, created.rootBranch.id);
    firstDraft.entities[0]!.role = "player_character";
    const first = ledger.commitAcceptedTurn(firstDraft);

    expect(first.entities[0]!.role).toBe("player_character");
    const competingDraft = createDraft(
      created.world.id,
      created.rootBranch.id,
      first.turn.id,
    );
    competingDraft.entities[0]!.role = "player_character";
    expect(() => ledger.commitAcceptedTurn(competingDraft)).toThrow(
      /player.*lineage|lineage.*player/i,
    );

    const overlayDraft = createDraft(
      created.world.id,
      created.rootBranch.id,
      first.turn.id,
    );
    overlayDraft.entities[0]!.lineage = {
      source: "existing",
      entityId: first.entities[0]!.id,
    };
    const overlay = ledger.commitAcceptedTurn(overlayDraft);
    expect(overlay.entities[0]!.role).toBe("player_character");
    expect(overlay.turn.acceptedOperations).toContainEqual({
      kind: "put_entity",
      entity: expect.objectContaining({ role: "player_character" }),
    });
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    }).entities[0]!.role).toBe("player_character");

    ledger.close();
  });
});
