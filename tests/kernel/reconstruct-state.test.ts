import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  replayAcceptedTurns,
  type StoredAcceptedTurn,
} from "../../src/kernel/reconstruct-state.js";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";
import type {
  AcceptedOperation,
  AcceptedTurnDraft,
  CommittedTurn,
} from "../../src/kernel/types.js";

const timestamp = "2026-07-23T00:00:00.000Z";

const createDatabasePath = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "world-ledger-reconstruct-"));
  return join(directory, "ledger.sqlite");
};

const emptyDraft = (
  worldId: string,
  branchId: string,
  expectedHeadTurnId: string | null,
  playerInput: string,
): AcceptedTurnDraft => ({
  worldId,
  branchId,
  expectedHeadTurnId,
  playerInput,
  entities: [],
  claims: [],
  obligations: [],
  events: [],
  eventLinks: [],
  outcome: {
    attemptedAction: playerInput,
    resolution: "succeeds",
    enablingClaims: [],
    obstructingClaims: [],
    resultingEvents: [],
    justification: "The accepted outcome follows from the visible state.",
  },
  claimTransitions: [],
  obligationTransitions: [],
});

const createFixture = () => {
  const path = createDatabasePath();
  let generatedIds = 0;
  let forbidNondeterminism = false;
  const ledger = new SqliteWorldLedger(path, {
    now: () => {
      if (forbidNondeterminism) throw new Error("clock consulted");
      return timestamp;
    },
    generateId: () => {
      if (forbidNondeterminism) throw new Error("ID generator consulted");
      return `generated-${++generatedIds}`;
    },
  });
  const created = ledger.createWorld({
    seedId: "salt-archive",
    seedVersion: 1,
    title: "The Salt Archive",
    rootBranchName: "main",
  });

  const firstDraft = emptyDraft(
    created.world.id,
    created.rootBranch.id,
    null,
    "I ask Mara what she saw.",
  );
  firstDraft.events = [{
    key: "mara-arrives",
    summary: "Mara arrives at the sealed archive.",
    participantEntities: [{ source: "draft", key: "mara" }],
  }];
  firstDraft.entities = [{
    key: "mara",
    lineage: { source: "new" },
    type: "character",
    canonicalName: "Mara",
    aliases: [],
    status: "materialized",
    description: "A wary archivist.",
    introducedByEventKey: "mara-arrives",
  }];
  firstDraft.claims = [{
    key: "seal-is-weak",
    scope: "world",
    subjectEntities: [{ source: "draft", key: "mara" }],
    relationKey: "seal_strength",
    object: "weak",
    text: "The archive seal may be weak.",
    stance: "accepts",
    confidence: "suspected",
    status: "provisional",
    visibility: "player_known",
    sourceEvent: { source: "draft", key: "mara-arrives" },
  }];
  firstDraft.outcome.resultingEvents = [{
    source: "draft",
    key: "mara-arrives",
  }];
  const first = ledger.commitAcceptedTurn(firstDraft);

  const secondDraft = emptyDraft(
    created.world.id,
    created.rootBranch.id,
    first.turn.id,
    "I inspect the seal with Mara.",
  );
  secondDraft.events = [{
    key: "seal-inspected",
    summary: "Mara confirms that the archive seal is failing.",
    participantEntities: [{ source: "draft", key: "mara" }],
  }];
  secondDraft.entities = [{
    key: "mara",
    lineage: {
      source: "existing",
      entityId: first.entities[0]!.id,
    },
    type: "character",
    canonicalName: "Mara Venn",
    aliases: ["Mara"],
    status: "materialized",
    description: "The archive's chief conservator.",
    introducedByEventKey: "seal-inspected",
  }];
  secondDraft.claimTransitions = [{
    claim: { source: "existing", id: first.claims[0]!.id },
    status: "confirmed",
    causedByEvent: { source: "draft", key: "seal-inspected" },
  }];
  secondDraft.obligations = [{
    key: "archive-floods",
    kind: "pressure",
    causalStrength: "process",
    name: "Rising floodwater",
    actorOrForce: { source: "draft", key: "mara" },
    objective: "Flood the archive.",
    stage: 0,
    stages: [{
      description: "Water reaches the archive threshold.",
      signals: ["Water hisses behind the seal."],
      consequences: ["The archive floor becomes wet."],
    }],
    advancementConditions: [],
    preventionConditions: [],
    status: "active",
    sourceEvent: { source: "draft", key: "seal-inspected" },
    participantEntities: [{ source: "draft", key: "mara" }],
  }];
  secondDraft.outcome.resultingEvents = [{
    source: "draft",
    key: "seal-inspected",
  }];
  const second = ledger.commitAcceptedTurn(secondDraft);

  const thirdDraft = emptyDraft(
    created.world.id,
    created.rootBranch.id,
    second.turn.id,
    "I brace the failing seal.",
  );
  thirdDraft.events = [{
    key: "seal-braced",
    summary: "The reinforced seal stops the floodwater.",
    participantEntities: [{
      source: "existing",
      id: second.entities[0]!.id,
    }],
  }];
  thirdDraft.eventLinks = [{
    fromEvent: { source: "draft", key: "seal-braced" },
    toEvent: { source: "existing", id: first.events[0]!.id },
    type: "enabled_by",
  }];
  thirdDraft.obligationTransitions = [{
    obligation: { source: "existing", id: second.obligations[0]!.id },
    status: "resolved",
    causedByEvent: { source: "draft", key: "seal-braced" },
  }];
  thirdDraft.claimTransitions = [{
    claim: { source: "existing", id: first.claims[0]!.id },
    status: "invalidated",
    causedByEvent: { source: "draft", key: "seal-braced" },
  }];
  thirdDraft.outcome.resultingEvents = [{
    source: "draft",
    key: "seal-braced",
  }];
  const third = ledger.commitAcceptedTurn(thirdDraft);

  return {
    path,
    ledger,
    created,
    first,
    second,
    third,
    forbidNondeterminism: () => {
      forbidNondeterminism = true;
    },
  };
};

const createSiblingReferenceFixture = () => {
  const fixture = createFixture();
  const { ledger, created, first } = fixture;
  const sibling = ledger.forkBranch({
    worldId: created.world.id,
    sourceBranchId: created.rootBranch.id,
    throughTurnId: first.turn.id,
    name: "sibling",
  });
  const child = ledger.forkBranch({
    worldId: created.world.id,
    sourceBranchId: created.rootBranch.id,
    throughTurnId: first.turn.id,
    name: "child",
  });

  const siblingDraft = emptyDraft(
    created.world.id,
    sibling.id,
    null,
    "I meet Sera on the sibling path.",
  );
  siblingDraft.events = [{
    key: "sera-arrives",
    summary: "Sera arrives on the sibling path.",
    participantEntities: [{ source: "draft", key: "sera" }],
  }];
  siblingDraft.entities = [{
    key: "sera",
    lineage: { source: "new" },
    type: "character",
    canonicalName: "Sera",
    aliases: [],
    status: "materialized",
    introducedByEventKey: "sera-arrives",
  }];
  siblingDraft.claims = [{
    key: "sera-knows-path",
    scope: "world",
    subjectEntities: [{ source: "draft", key: "sera" }],
    text: "Sera knows the sibling path.",
    stance: "accepts",
    status: "confirmed",
    visibility: "player_known",
    sourceEvent: { source: "draft", key: "sera-arrives" },
  }];
  siblingDraft.outcome.resultingEvents = [{
    source: "draft",
    key: "sera-arrives",
  }];
  const siblingTurn = ledger.commitAcceptedTurn(siblingDraft);

  const childDraft = emptyDraft(
    created.world.id,
    child.id,
    null,
    "I continue down the child path.",
  );
  childDraft.events = [{
    key: "child-path-entered",
    summary: "The child path is entered.",
    participantEntities: [{
      source: "existing",
      id: first.entities[0]!.id,
    }],
  }];
  childDraft.claims = [{
    key: "child-path-open",
    scope: "world",
    subjectEntities: [{
      source: "existing",
      id: first.entities[0]!.id,
    }],
    text: "The child path remains open.",
    stance: "accepts",
    status: "confirmed",
    visibility: "player_known",
    sourceEvent: { source: "draft", key: "child-path-entered" },
  }];
  childDraft.outcome.enablingClaims = [{
    source: "draft",
    key: "child-path-open",
  }];
  childDraft.outcome.resultingEvents = [{
    source: "draft",
    key: "child-path-entered",
  }];
  const childTurn = ledger.commitAcceptedTurn(childDraft);

  return {
    ...fixture,
    sibling,
    siblingTurn,
    child,
    childTurn,
  };
};

const asStoredTurn = (committed: CommittedTurn): StoredAcceptedTurn => ({
  turn: committed.turn,
  events: committed.events,
  eventLinks: committed.eventLinks,
  outcome: committed.outcome,
});

const requireOperation = (
  stored: StoredAcceptedTurn,
  kind: AcceptedOperation["kind"],
): AcceptedOperation => {
  const operation = stored.turn.acceptedOperations.find((candidate) =>
    candidate.kind === kind);
  if (!operation) {
    throw new Error(`Expected fixture turn to contain ${kind}`);
  }
  return operation;
};

const expectReplayCorruption = (
  replay: () => unknown,
  turnId: string,
  reason: RegExp,
) => {
  let replayError: unknown;
  try {
    replay();
  } catch (error) {
    replayError = error;
  }

  expect(replayError).toBeInstanceOf(Error);
  expect((replayError as Error).message).toMatch(
    new RegExp(`Corrupt stored turn ${turnId}`, "i"),
  );
  expect((replayError as Error).message).toMatch(reason);
  expect((replayError as Error & { cause?: unknown }).cause).toBeInstanceOf(
    Error,
  );
  expect(
    ((replayError as Error & { cause: Error }).cause).message,
  ).toMatch(reason);
};

describe("root accepted-turn reconstruction", () => {
  it("replays deterministic effective state and preserves ordered immutable provenance", () => {
    const fixture = createFixture();
    const {
      ledger,
      created,
      first,
      second,
      third,
    } = fixture;
    fixture.forbidNondeterminism();

    const reconstructed = ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    });
    const repeated = ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    });

    expect(repeated).toEqual(reconstructed);
    expect(reconstructed).toMatchObject({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    });
    expect(reconstructed).not.toHaveProperty("throughTurnId");
    expect(reconstructed).not.toHaveProperty("turn");
    expect(reconstructed.turns).toEqual([
      first.turn,
      second.turn,
      third.turn,
    ]);
    expect(reconstructed.events).toEqual([
      ...first.events,
      ...second.events,
      ...third.events,
    ]);
    expect(reconstructed.outcomes).toEqual([
      first.outcome,
      second.outcome,
      third.outcome,
    ]);
    expect(reconstructed.eventLinks).toEqual(third.eventLinks);
    expect(reconstructed.entities).toEqual(second.entities);
    expect(reconstructed.claims).toEqual([{
      ...first.claims[0]!,
      status: "invalidated",
      validUntilEventId: third.events[0]!.id,
    }]);
    expect(reconstructed.obligations).toEqual([{
      ...second.obligations[0]!,
      status: "resolved",
    }]);
    expect(reconstructed.turns[1]!.acceptedOperations).toContainEqual({
      kind: "transition_claim",
      claimId: first.claims[0]!.id,
      status: "confirmed",
      causedByEventId: second.events[0]!.id,
      validUntilEventId: second.events[0]!.id,
    });
    expect(reconstructed.turns[2]!.acceptedOperations).toContainEqual({
      kind: "transition_claim",
      claimId: first.claims[0]!.id,
      status: "invalidated",
      causedByEventId: third.events[0]!.id,
      validUntilEventId: third.events[0]!.id,
    });
    expect(reconstructed.turns[2]!.acceptedOperations).toContainEqual({
      kind: "transition_obligation",
      obligationId: second.obligations[0]!.id,
      status: "resolved",
      causedByEventId: third.events[0]!.id,
    });
    expect(first.claims[0]!.status).toBe("provisional");
    expect(second.obligations[0]!.status).toBe("active");

    ledger.close();
  });

  it("uses an inclusive visible cutoff and ignores snapshots", () => {
    const fixture = createFixture();
    const {
      path,
      ledger,
      created,
      first,
      second,
    } = fixture;
    ledger.close();

    const database = new DatabaseSync(path);
    database.prepare(
      `INSERT INTO snapshots (
        world_id, branch_id, as_of_turn_id, payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?)`,
    ).run(
      created.world.id,
      created.rootBranch.id,
      second.turn.id,
      JSON.stringify({ corruptAsState: true }),
      timestamp,
    );
    database.prepare(
      "UPDATE entities SET canonical_name = ? WHERE id = ?",
    ).run("A stale projection", second.entities[0]!.id);
    database.prepare(
      "UPDATE claims SET status = ? WHERE id = ?",
    ).run("disputed", first.claims[0]!.id);
    database.prepare(
      "UPDATE obligations SET status = ? WHERE id = ?",
    ).run("collapsed", second.obligations[0]!.id);
    database.close();

    const reconstructionLedger = new SqliteWorldLedger(path, {
      now: () => {
        throw new Error("clock consulted");
      },
      generateId: () => {
        throw new Error("ID generator consulted");
      },
    });
    const throughFirst = reconstructionLedger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
    });
    const throughSecond = reconstructionLedger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      throughTurnId: second.turn.id,
    });

    expect(throughFirst).toMatchObject({
      throughTurnId: first.turn.id,
      turns: [first.turn],
      entities: first.entities,
      claims: first.claims,
      obligations: [],
      events: first.events,
      eventLinks: [],
      outcomes: [first.outcome],
    });
    expect(throughSecond.turns).toEqual([first.turn, second.turn]);
    expect(throughSecond.events).toEqual([...first.events, ...second.events]);
    expect(throughSecond.eventLinks).toEqual([]);
    expect(throughSecond.entities).toEqual(second.entities);
    expect(throughSecond.claims[0]).toMatchObject({
      status: "confirmed",
      validUntilEventId: second.events[0]!.id,
    });
    expect(throughSecond.obligations[0]).toMatchObject({ status: "active" });

    reconstructionLedger.close();
  });

  it("rejects unknown and non-visible cutoffs and reconstructs non-root targets", () => {
    const fixture = createFixture();
    const {
      path,
      ledger,
      created,
    } = fixture;

    const database = new DatabaseSync(path);
    database.prepare(
      `INSERT INTO branches (
        id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      "sibling-branch",
      created.world.id,
      created.rootBranch.id,
      null,
      "sibling",
      timestamp,
    );
    database.close();
    const siblingDraft = emptyDraft(
      created.world.id,
      "sibling-branch",
      null,
      "I take another path.",
    );
    siblingDraft.events = [{
      key: "path-taken",
      summary: "A different path is taken.",
      participantEntities: [],
    }];
    siblingDraft.outcome.resultingEvents = [{
      source: "draft",
      key: "path-taken",
    }];
    const sibling = ledger.commitAcceptedTurn(siblingDraft);

    expect(() => ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      throughTurnId: "missing-turn",
    })).toThrow(/missing-turn.*not visible/i);
    expect(() => ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
      throughTurnId: sibling.turn.id,
    })).toThrow(new RegExp(`${sibling.turn.id}.*not visible`, "i"));
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: "sibling-branch",
    })).toMatchObject({
      worldId: created.world.id,
      branchId: "sibling-branch",
      turns: [sibling.turn],
    });

    ledger.close();
  });

  it("fails closed with the owning turn ID for corrupt stored JSON", () => {
    const fixture = createFixture();
    const {
      path,
      ledger,
      created,
      second,
    } = fixture;
    ledger.close();

    const database = new DatabaseSync(path);
    database.prepare(
      "UPDATE turns SET accepted_operations_json = ? WHERE id = ?",
    ).run(JSON.stringify({ not: "an operation array" }), second.turn.id);
    database.close();

    const reconstructionLedger = new SqliteWorldLedger(path);
    expect(() => reconstructionLedger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    })).toThrow(new RegExp(`corrupt stored turn ${second.turn.id}`, "i"));
    reconstructionLedger.close();
  });

  it("names the owning turn for schema-valid semantic replay corruption", () => {
    const fixture = createFixture();
    const {
      path,
      ledger,
      created,
      second,
    } = fixture;
    ledger.close();

    const database = new DatabaseSync(path);
    database.prepare(
      "UPDATE turns SET accepted_operations_json = ? WHERE id = ?",
    ).run(
      JSON.stringify([
        ...second.turn.acceptedOperations,
        {
          kind: "transition_claim",
          claimId: "missing-claim",
          status: "confirmed",
          causedByEventId: second.events[0]!.id,
          validUntilEventId: second.events[0]!.id,
        },
      ]),
      second.turn.id,
    );
    database.close();

    const reconstructionLedger = new SqliteWorldLedger(path);
    let replayError: unknown;
    try {
      reconstructionLedger.reconstruct({
        worldId: created.world.id,
        branchId: created.rootBranch.id,
      });
    } catch (error) {
      replayError = error;
    }

    expect(replayError).toBeInstanceOf(Error);
    expect((replayError as Error).message).toMatch(
      new RegExp(`corrupt stored turn ${second.turn.id}`, "i"),
    );
    expect((replayError as Error).message).toMatch(
      /missing-claim.*visible claim/i,
    );
    expect((replayError as Error & { cause?: unknown }).cause).toBeInstanceOf(
      Error,
    );
    expect(
      ((replayError as Error & { cause: Error }).cause).message,
    ).toMatch(/missing-claim.*visible claim/i);

    reconstructionLedger.close();
  });

  it("validates first-class record JSON with the owning turn ID", () => {
    const fixture = createFixture();
    const {
      path,
      ledger,
      created,
      third,
    } = fixture;
    ledger.close();

    const database = new DatabaseSync(path);
    database.prepare(
      "UPDATE events SET participant_ids_json = ? WHERE id = ?",
    ).run(JSON.stringify("not-an-array"), third.events[0]!.id);
    database.close();

    const reconstructionLedger = new SqliteWorldLedger(path);
    expect(() => reconstructionLedger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    })).toThrow(new RegExp(`corrupt stored turn ${third.turn.id}`, "i"));
    reconstructionLedger.close();
  });

  type SiblingReferenceCase = {
    name: string;
    mutate: (
      database: DatabaseSync,
      fixture: ReturnType<typeof createSiblingReferenceFixture>,
    ) => void;
    reason: RegExp;
  };

  const siblingReferenceCases: SiblingReferenceCase[] = [
    {
      name: "entity",
      mutate: (database, fixture) => {
        database.prepare(
          "UPDATE events SET participant_ids_json = ? WHERE id = ?",
        ).run(
          JSON.stringify([fixture.siblingTurn.entities[0]!.id]),
          fixture.childTurn.events[0]!.id,
        );
      },
      reason: /participantIds.*visible entity/i,
    },
    {
      name: "event",
      mutate: (database, fixture) => {
        const operations = structuredClone(
          fixture.childTurn.turn.acceptedOperations,
        );
        const operation = operations.find(({ kind }) => kind === "put_claim");
        if (!operation || operation.kind !== "put_claim") {
          throw new Error("Expected a child claim");
        }
        operation.claim.sourceEventId = fixture.siblingTurn.events[0]!.id;
        database.prepare(
          "UPDATE turns SET accepted_operations_json = ? WHERE id = ?",
        ).run(JSON.stringify(operations), fixture.childTurn.turn.id);
      },
      reason: /sourceEventId.*visible event/i,
    },
    {
      name: "claim",
      mutate: (database, fixture) => {
        database.prepare(
          "UPDATE outcomes SET enabling_claim_ids_json = ? WHERE turn_id = ?",
        ).run(
          JSON.stringify([fixture.siblingTurn.claims[0]!.id]),
          fixture.childTurn.turn.id,
        );
      },
      reason: /enablingClaimIds.*visible claim/i,
    },
  ];

  it.each(siblingReferenceCases)(
    "rejects a sibling-only $name relationship on a child branch",
    ({ mutate, reason }) => {
      const fixture = createSiblingReferenceFixture();
      fixture.ledger.close();
      const database = new DatabaseSync(fixture.path);
      database.exec("PRAGMA foreign_keys = OFF");
      mutate(database, fixture);
      database.close();

      const corruptLedger = new SqliteWorldLedger(fixture.path);
      expectReplayCorruption(
        () => corruptLedger.reconstruct({
          worldId: fixture.created.world.id,
          branchId: fixture.child.id,
        }),
        fixture.childTurn.turn.id,
        reason,
      );
      corruptLedger.close();
    },
  );
});

describe("replayAcceptedTurns", () => {
  type CorruptionCase = {
    name: string;
    owningTurn: "first" | "second" | "third";
    mutate: (stored: StoredAcceptedTurn) => void;
    reason: RegExp;
  };

  const corruptionCases: CorruptionCase[] = [
    {
      name: "an event participant that is not a visible entity",
      owningTurn: "first",
      mutate: (stored) => {
        stored.events[0] = {
          ...stored.events[0]!,
          participantIds: ["missing-entity"],
        };
      },
      reason: /event .*participantIds.*missing-entity.*visible entity/i,
    },
    {
      name: "an event location that is not a visible entity",
      owningTurn: "first",
      mutate: (stored) => {
        stored.events[0] = {
          ...stored.events[0]!,
          locationId: "missing-location",
        };
      },
      reason: /event .*locationId.*missing-location.*visible entity/i,
    },
    {
      name: "an event location that is a visible character",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_entity");
        if (operation.kind !== "put_entity") throw new Error("unreachable");
        stored.events[0] = {
          ...stored.events[0]!,
          locationId: operation.entity.id,
        };
      },
      reason: /event .*locationId.*character.*location entity/i,
    },
    {
      name: "an entity introduction outside its owning turn",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_entity");
        if (operation.kind !== "put_entity") throw new Error("unreachable");
        operation.entity = {
          ...operation.entity,
          introducedByEventId: "missing-event",
        };
      },
      reason: /entity .*introducedByEventId.*missing-event.*owning turn/i,
    },
    {
      name: "an entity validity event outside its owning turn",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_entity");
        if (operation.kind !== "put_entity") throw new Error("unreachable");
        operation.entity = {
          ...operation.entity,
          validUntilEventId: "missing-event",
        };
      },
      reason: /entity .*validUntilEventId.*missing-event.*owning turn/i,
    },
    {
      name: "a belief holder that is not a visible entity",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_claim");
        if (operation.kind !== "put_claim") throw new Error("unreachable");
        operation.claim = {
          ...operation.claim,
          scope: "belief",
          holderId: "missing-entity",
        };
      },
      reason: /claim .*holderId.*missing-entity.*visible entity/i,
    },
    {
      name: "a claim subject that is not a visible entity",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_claim");
        if (operation.kind !== "put_claim") throw new Error("unreachable");
        operation.claim = {
          ...operation.claim,
          subjectEntityIds: ["missing-entity"],
        };
      },
      reason: /claim .*subjectEntityIds.*missing-entity.*visible entity/i,
    },
    {
      name: "a claim source that is not a visible event",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_claim");
        if (operation.kind !== "put_claim") throw new Error("unreachable");
        operation.claim = {
          ...operation.claim,
          sourceEventId: "missing-event",
        };
      },
      reason: /claim .*sourceEventId.*missing-event.*visible event/i,
    },
    {
      name: "an optional claim event that is not visible",
      owningTurn: "first",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_claim");
        if (operation.kind !== "put_claim") throw new Error("unreachable");
        operation.claim = {
          ...operation.claim,
          learnedByEventId: "missing-event",
        };
      },
      reason: /claim .*learnedByEventId.*missing-event.*visible event/i,
    },
    {
      name: "an obligation source that is not a visible event",
      owningTurn: "second",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_obligation");
        if (operation.kind !== "put_obligation") throw new Error("unreachable");
        operation.obligation = {
          ...operation.obligation,
          sourceEventId: "missing-event",
        };
      },
      reason: /obligation .*sourceEventId.*missing-event.*visible event/i,
    },
    {
      name: "an obligation participant that is not a visible entity",
      owningTurn: "second",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_obligation");
        if (operation.kind !== "put_obligation") throw new Error("unreachable");
        operation.obligation = {
          ...operation.obligation,
          participantEntityIds: ["missing-entity"],
        };
      },
      reason: /obligation .*participantEntityIds.*missing-entity.*visible entity/i,
    },
    {
      name: "a pressure actor that is not a visible entity",
      owningTurn: "second",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_obligation");
        if (
          operation.kind !== "put_obligation"
          || operation.obligation.kind !== "pressure"
        ) {
          throw new Error("Expected a pressure fixture");
        }
        operation.obligation = {
          ...operation.obligation,
          actorOrForceId: "missing-entity",
        };
      },
      reason: /obligation .*actorOrForceId.*missing-entity.*visible entity/i,
    },
    {
      name: "a scheduled-effect trigger with a dangling entity",
      owningTurn: "second",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_obligation");
        if (operation.kind !== "put_obligation") throw new Error("unreachable");
        const obligation = operation.obligation;
        operation.obligation = {
          id: obligation.id,
          worldId: obligation.worldId,
          branchId: obligation.branchId,
          sourceEventId: obligation.sourceEventId,
          participantEntityIds: obligation.participantEntityIds,
          kind: "scheduled_effect",
          causalStrength: "committed",
          description: "The archive seals when the location is entered.",
          trigger: {
            kind: "location_entered",
            locationId: "missing-location",
          },
          preventionConditions: [],
          status: "pending",
        };
      },
      reason: /obligation .*trigger.*missing-location.*visible entity/i,
    },
    {
      name: "a pressure condition with a dangling claim",
      owningTurn: "second",
      mutate: (stored) => {
        const operation = requireOperation(stored, "put_obligation");
        if (
          operation.kind !== "put_obligation"
          || operation.obligation.kind !== "pressure"
        ) {
          throw new Error("Expected a pressure fixture");
        }
        operation.obligation = {
          ...operation.obligation,
          advancementConditions: [{
            trigger: {
              kind: "claim_changed",
              claimId: "missing-claim",
            },
            polarity: "is_true",
          }],
        };
      },
      reason: /obligation .*advancementConditions.*missing-claim.*visible claim/i,
    },
    {
      name: "a pressure location condition that names a visible character",
      owningTurn: "second",
      mutate: (stored) => {
        const entityOperation = requireOperation(stored, "put_entity");
        const obligationOperation = requireOperation(
          stored,
          "put_obligation",
        );
        if (
          entityOperation.kind !== "put_entity"
          || obligationOperation.kind !== "put_obligation"
          || obligationOperation.obligation.kind !== "pressure"
        ) {
          throw new Error("Expected character and pressure fixtures");
        }
        obligationOperation.obligation = {
          ...obligationOperation.obligation,
          advancementConditions: [{
            trigger: {
              kind: "location_entered",
              locationId: entityOperation.entity.id,
            },
            polarity: "is_true",
          }],
        };
      },
      reason: /obligation .*advancementConditions.*locationId.*character.*location entity/i,
    },
    {
      name: "outcome evidence that is not a visible claim",
      owningTurn: "first",
      mutate: (stored) => {
        stored.outcome = {
          ...stored.outcome,
          enablingClaimIds: ["missing-claim"],
        };
      },
      reason: /outcome .*enablingClaimIds.*missing-claim.*visible claim/i,
    },
    {
      name: "an outcome event outside its owning turn",
      owningTurn: "first",
      mutate: (stored) => {
        stored.outcome = {
          ...stored.outcome,
          resultingEventIds: ["missing-event"],
        };
      },
      reason: /outcome .*resultingEventIds.*missing-event.*owning turn/i,
    },
    {
      name: "an event link whose explained event is not on its owning turn",
      owningTurn: "third",
      mutate: (stored) => {
        stored.eventLinks[0] = {
          ...stored.eventLinks[0]!,
          fromEventId: "missing-event",
        };
      },
      reason: /event link .*fromEventId.*missing-event.*owning turn/i,
    },
    {
      name: "an event link whose target is not strictly earlier",
      owningTurn: "third",
      mutate: (stored) => {
        stored.eventLinks[0] = {
          ...stored.eventLinks[0]!,
          toEventId: stored.eventLinks[0]!.fromEventId,
        };
      },
      reason: /event link .*cause.*strictly earlier/i,
    },
    {
      name: "a transition cause that is not a visible event",
      owningTurn: "second",
      mutate: (stored) => {
        const operation = requireOperation(stored, "transition_claim");
        if (operation.kind !== "transition_claim") {
          throw new Error("unreachable");
        }
        operation.causedByEventId = "missing-event";
        operation.validUntilEventId = "missing-event";
      },
      reason: /transition cause missing-event.*visible event/i,
    },
  ];

  it.each(corruptionCases)(
    "rejects $name with owning-turn attribution and a cause",
    ({ owningTurn, mutate, reason }) => {
      const fixture = createFixture();
      const committedTurns = [
        fixture.first,
        fixture.second,
        fixture.third,
      ];
      const owningIndex = {
        first: 0,
        second: 1,
        third: 2,
      }[owningTurn];
      const corrupt = structuredClone(asStoredTurn(
        committedTurns[owningIndex]!,
      ));
      mutate(corrupt);
      const history = committedTurns
        .slice(0, owningIndex)
        .map(asStoredTurn);
      history.push(corrupt);

      expectReplayCorruption(
        () => replayAcceptedTurns(history),
        corrupt.turn.id,
        reason,
      );

      fixture.ledger.close();
    },
  );

  it("rejects missing transition targets and conflicting immutable IDs", () => {
    const fixture = createFixture();
    const { ledger, first, second } = fixture;
    const storedFirst = asStoredTurn(first);
    const storedSecond = asStoredTurn(second);
    const missingTransition: AcceptedOperation = {
      kind: "transition_claim",
      claimId: "missing-claim",
      status: "confirmed",
      causedByEventId: second.events[0]!.id,
      validUntilEventId: second.events[0]!.id,
    };
    const withMissingTarget: StoredAcceptedTurn = {
      ...storedSecond,
      turn: {
        ...storedSecond.turn,
        acceptedOperations: [
          ...storedSecond.turn.acceptedOperations,
          missingTransition,
        ],
      },
    };

    expect(() => replayAcceptedTurns([
      storedFirst,
      withMissingTarget,
    ])).toThrow(/missing-claim.*visible claim/i);

    const conflictingClaim: AcceptedOperation = {
      kind: "put_claim",
      claim: {
        ...first.claims[0]!,
        text: "A conflicting immutable claim payload.",
      },
    };
    const withConflict: StoredAcceptedTurn = {
      ...storedSecond,
      turn: {
        ...storedSecond.turn,
        acceptedOperations: [
          conflictingClaim,
          ...storedSecond.turn.acceptedOperations,
        ],
      },
    };

    expect(() => replayAcceptedTurns([
      storedFirst,
      withConflict,
    ])).toThrow(new RegExp(`${first.claims[0]!.id}.*conflicting`, "i"));

    ledger.close();
  });

  it("requires claim validity to name the transition's causal event", () => {
    const fixture = createFixture();
    const { ledger, first, second } = fixture;
    const storedSecond = asStoredTurn(second);
    const inconsistentOperations = storedSecond.turn.acceptedOperations.map(
      (operation): AcceptedOperation => operation.kind === "transition_claim"
        ? {
            ...operation,
            validUntilEventId: first.events[0]!.id,
          }
        : operation,
    );

    expect(() => replayAcceptedTurns([
      asStoredTurn(first),
      {
        ...storedSecond,
        turn: {
          ...storedSecond.turn,
          acceptedOperations: inconsistentOperations,
        },
      },
    ])).toThrow(/validUntilEventId.*causal event/i);

    ledger.close();
  });

  it("compares repeated claim IDs with the immutable creation payload", () => {
    const fixture = createFixture();
    const { ledger, first, second } = fixture;
    const storedSecond = asStoredTurn(second);
    const replayWith = (claim: typeof first.claims[number]) =>
      replayAcceptedTurns([
        asStoredTurn(first),
        {
          ...storedSecond,
          turn: {
            ...storedSecond.turn,
            acceptedOperations: [
              ...storedSecond.turn.acceptedOperations,
              { kind: "put_claim", claim },
            ],
          },
        },
      ]);

    expect(replayWith(first.claims[0]!)).toMatchObject({
      claims: [{ status: "confirmed" }],
    });
    expect(() => replayWith({
      ...first.claims[0]!,
      status: "confirmed",
      validUntilEventId: second.events[0]!.id,
    })).toThrow(new RegExp(`${first.claims[0]!.id}.*conflicting`, "i"));

    ledger.close();
  });

  it("compares repeated obligation IDs with the immutable creation payload", () => {
    const fixture = createFixture();
    const { ledger, first, second, third } = fixture;
    const storedThird = asStoredTurn(third);
    const pressure = second.obligations[0]!;
    if (pressure.kind !== "pressure") {
      throw new Error("Expected the fixture to create a pressure");
    }
    const replayWith = (obligation: typeof pressure) =>
      replayAcceptedTurns([
      asStoredTurn(first),
      asStoredTurn(second),
      {
        ...storedThird,
        turn: {
          ...storedThird.turn,
          acceptedOperations: [
            ...storedThird.turn.acceptedOperations,
            { kind: "put_obligation", obligation },
          ],
        },
      },
    ]);

    expect(replayWith(pressure)).toMatchObject({
      obligations: [{ status: "resolved" }],
    });
    expect(() => replayWith({
      ...pressure,
      status: "resolved",
    })).toThrow(new RegExp(`${pressure.id}.*conflicting`, "i"));

    ledger.close();
  });
});
