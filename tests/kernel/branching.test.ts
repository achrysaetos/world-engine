import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";
import type {
  AcceptedTurnDraft,
  BranchRecord,
  CommittedTurn,
  CreatedWorld,
} from "../../src/kernel/types.js";

const timestamp = "2026-07-23T00:00:00.000Z";

const createDatabasePath = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "world-ledger-branching-"));
  return join(directory, "ledger.sqlite");
};

const createLedger = (path = createDatabasePath()) => {
  let generatedIds = 0;
  return {
    path,
    ledger: new SqliteWorldLedger(path, {
      now: () => timestamp,
      generateId: () => `generated-${++generatedIds}`,
    }),
  };
};

const createWorld = (
  ledger: SqliteWorldLedger,
  title = "The Salt Archive",
): CreatedWorld => ledger.createWorld({
  seedId: title.toLowerCase().replaceAll(" ", "-"),
  seedVersion: 1,
  title,
  rootBranchName: "main",
});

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

const addEvent = (
  draft: AcceptedTurnDraft,
  key: string,
  summary: string,
) => {
  draft.events.push({
    key,
    summary,
    participantEntities: [],
  });
  draft.outcome.resultingEvents.push({ source: "draft", key });
};

const commitRootHistory = (
  ledger: SqliteWorldLedger,
  created: CreatedWorld,
  afterFirst?: (first: CommittedTurn) => void,
): {
  first: CommittedTurn;
  second: CommittedTurn;
  third: CommittedTurn;
} => {
  const firstDraft = emptyDraft(
    created.world.id,
    created.rootBranch.id,
    null,
    "I meet Mara at the archive.",
  );
  addEvent(firstDraft, "mara-arrives", "Mara arrives at the archive.");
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
  firstDraft.events[0]!.participantEntities = [{
    source: "draft",
    key: "mara",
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
  firstDraft.obligations = [{
    key: "inspect-seal",
    kind: "thread",
    causalStrength: "optional",
    description: "Inspect the archive seal.",
    salience: "high",
    status: "open",
    sourceEvent: { source: "draft", key: "mara-arrives" },
    participantEntities: [{ source: "draft", key: "mara" }],
  }];
  const first = ledger.commitAcceptedTurn(firstDraft);
  afterFirst?.(first);

  const secondDraft = emptyDraft(
    created.world.id,
    created.rootBranch.id,
    first.turn.id,
    "I inspect the seal with Mara.",
  );
  addEvent(secondDraft, "seal-inspected", "Mara confirms the failing seal.");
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
  secondDraft.events[0]!.participantEntities = [{
    source: "draft",
    key: "mara",
  }];
  secondDraft.claimTransitions = [{
    claim: { source: "existing", id: first.claims[0]!.id },
    status: "confirmed",
    causedByEvent: { source: "draft", key: "seal-inspected" },
  }];
  secondDraft.obligationTransitions = [{
    obligation: { source: "existing", id: first.obligations[0]!.id },
    status: "resolved",
    causedByEvent: { source: "draft", key: "seal-inspected" },
  }];
  const second = ledger.commitAcceptedTurn(secondDraft);

  const thirdDraft = emptyDraft(
    created.world.id,
    created.rootBranch.id,
    second.turn.id,
    "I brace the seal.",
  );
  addEvent(thirdDraft, "seal-braced", "The archive seal is braced.");
  thirdDraft.events[0]!.participantEntities = [{
    source: "existing",
    id: second.entities[0]!.id,
  }];
  const third = ledger.commitAcceptedTurn(thirdDraft);

  return { first, second, third };
};

const childOverlayDraft = (
  worldId: string,
  branchId: string,
  expectedHeadTurnId: string | null,
  entityId: string,
  name = "Mara of the East Wing",
): AcceptedTurnDraft => {
  const draft = emptyDraft(
    worldId,
    branchId,
    expectedHeadTurnId,
    `I follow ${name}.`,
  );
  addEvent(draft, "path-chosen", `${name} chooses another path.`);
  draft.entities = [{
    key: "mara",
    lineage: { source: "existing", entityId },
    type: "character",
    canonicalName: name,
    aliases: ["Mara"],
    status: "materialized",
    description: "Mara as established on this branch.",
    introducedByEventKey: "path-chosen",
  }];
  draft.events[0]!.participantEntities = [{
    source: "draft",
    key: "mara",
  }];
  return draft;
};

const exclusiveEntityDraft = (
  worldId: string,
  branchId: string,
  canonicalName: string,
): AcceptedTurnDraft => {
  const draft = emptyDraft(
    worldId,
    branchId,
    null,
    `I meet ${canonicalName}.`,
  );
  addEvent(draft, "entity-arrives", `${canonicalName} arrives.`);
  draft.entities = [{
    key: "exclusive",
    lineage: { source: "new" },
    type: "character",
    canonicalName,
    aliases: [],
    status: "materialized",
    introducedByEventKey: "entity-arrives",
  }];
  draft.events[0]!.participantEntities = [{
    source: "draft",
    key: "exclusive",
  }];
  return draft;
};

const readCount = (
  path: string,
  table: "branches" | "turns" | "entities" | "claims" | "events",
): number => {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    return (
      database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
        count: number;
      }
    ).count;
  } finally {
    database.close();
  }
};

const mutateDatabase = (
  path: string,
  mutate: (database: DatabaseSync) => void,
) => {
  const database = new DatabaseSync(path);
  try {
    database.exec("PRAGMA foreign_keys = OFF");
    mutate(database);
  } finally {
    database.close();
  }
};

describe("copy-on-write branches", () => {
  it("reconstructs a frozen parent prefix followed by isolated child-local history", () => {
    const { path, ledger } = createLedger();
    const created = createWorld(ledger);
    let child: BranchRecord | undefined;
    const { first, second, third } = commitRootHistory(
      ledger,
      created,
      (firstTurn) => {
        const turnsBeforeFork = readCount(path, "turns");
        const entitiesBeforeFork = readCount(path, "entities");
        child = ledger.forkBranch({
          worldId: created.world.id,
          sourceBranchId: created.rootBranch.id,
          throughTurnId: firstTurn.turn.id,
          name: "east-wing",
        });
        expect(readCount(path, "turns")).toBe(turnsBeforeFork);
        expect(readCount(path, "entities")).toBe(entitiesBeforeFork);
      },
    );
    if (!child) {
      throw new Error("Expected the child fork to be created after turn one");
    }

    expect(child).toMatchObject({
      worldId: created.world.id,
      parentBranchId: created.rootBranch.id,
      forkedFromTurnId: first.turn.id,
      name: "east-wing",
    });

    const childDraft = childOverlayDraft(
      created.world.id,
      child.id,
      null,
      first.entities[0]!.id,
    );
    childDraft.eventLinks = [{
      fromEvent: { source: "draft", key: "path-chosen" },
      toEvent: { source: "existing", id: first.events[0]!.id },
      type: "enabled_by",
    }];
    childDraft.claimTransitions = [{
      claim: { source: "existing", id: first.claims[0]!.id },
      status: "disputed",
      causedByEvent: { source: "draft", key: "path-chosen" },
    }];
    childDraft.obligationTransitions = [{
      obligation: { source: "existing", id: first.obligations[0]!.id },
      status: "discarded",
      causedByEvent: { source: "draft", key: "path-chosen" },
    }];
    const childTurn = ledger.commitAcceptedTurn(childDraft);

    expect(childTurn.turn.ordinal).toBe(1);
    expect(childTurn.entities[0]!.lineageId).toBe(
      first.entities[0]!.lineageId,
    );
    expect(childTurn.entities[0]!.branchId).toBe(child.id);

    const childState = ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
    });
    expect(childState.turns).toEqual([first.turn, childTurn.turn]);
    expect(childState.entities).toEqual(childTurn.entities);
    expect(childState.claims).toEqual([{
      ...first.claims[0]!,
      status: "disputed",
      validUntilEventId: childTurn.events[0]!.id,
    }]);
    expect(childState.obligations).toEqual([{
      ...first.obligations[0]!,
      status: "discarded",
    }]);
    expect(childState.events).toEqual([
      ...first.events,
      ...childTurn.events,
    ]);
    expect(childState.eventLinks).toEqual(childTurn.eventLinks);
    expect(childState.outcomes).toEqual([
      first.outcome,
      childTurn.outcome,
    ]);
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
      throughTurnId: childTurn.turn.id,
    })).toEqual({
      ...childState,
      throughTurnId: childTurn.turn.id,
    });

    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
      throughTurnId: first.turn.id,
    })).toMatchObject({
      throughTurnId: first.turn.id,
      turns: [first.turn],
      entities: first.entities,
      claims: first.claims,
      obligations: first.obligations,
    });

    const rootState = ledger.reconstruct({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    });
    expect(rootState.turns).toEqual([first.turn, second.turn, third.turn]);
    expect(rootState.entities).toEqual(second.entities);
    expect(rootState.entities).not.toContainEqual(childTurn.entities[0]);
    expect(rootState.claims[0]).toMatchObject({ status: "confirmed" });

    const sibling = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
      name: "west-wing",
    });
    const siblingState = ledger.reconstruct({
      worldId: created.world.id,
      branchId: sibling.id,
    });
    expect(siblingState.turns).toEqual([first.turn]);
    expect(siblingState.entities).toEqual(first.entities);
    expect(siblingState.events).not.toContainEqual(childTurn.events[0]);
    expect(siblingState.claims[0]).toMatchObject({ status: "provisional" });

    ledger.close();
  });

  it("never exposes sibling or descendant entity rows as overlay lineage sources", () => {
    const { ledger } = createLedger();
    const created = createWorld(ledger);
    const { first } = commitRootHistory(ledger, created);
    const child = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
      name: "child",
    });
    const childTurn = ledger.commitAcceptedTurn(childOverlayDraft(
      created.world.id,
      child.id,
      null,
      first.entities[0]!.id,
    ));
    const sibling = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
      name: "sibling",
    });
    const siblingTurn = ledger.commitAcceptedTurn(exclusiveEntityDraft(
      created.world.id,
      sibling.id,
      "Sibling-only Sera",
    ));
    const descendant = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: child.id,
      throughTurnId: childTurn.turn.id,
      name: "descendant",
    });
    const descendantTurn = ledger.commitAcceptedTurn(exclusiveEntityDraft(
      created.world.id,
      descendant.id,
      "Descendant-only Daro",
    ));

    for (const entityId of [
      siblingTurn.entities[0]!.id,
      descendantTurn.entities[0]!.id,
      "unknown-entity",
      childTurn.entities[0]!.lineageId,
    ]) {
      expect(() => ledger.commitAcceptedTurn(childOverlayDraft(
        created.world.id,
        child.id,
        childTurn.turn.id,
        entityId,
      ))).toThrow(/visible entity.*lineage overlay/i);
    }

    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: sibling.id,
    }).turns).not.toContainEqual(childTurn.turn);
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
    }).turns).not.toContainEqual(descendantTurn.turn);

    ledger.close();
  });

  it("orders inherited and child-local event-link causes by effective event history", () => {
    const { ledger } = createLedger();
    const created = createWorld(ledger);
    const { first } = commitRootHistory(ledger, created);
    const child = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
      name: "ordered-links",
    });
    const draft = emptyDraft(
      created.world.id,
      child.id,
      null,
      "I compare two causes.",
    );
    draft.events = [{
      key: "child-cause",
      summary: "A child-local cause occurs.",
      participantEntities: [],
    }, {
      key: "explained",
      summary: "A later child event is explained.",
      participantEntities: [],
    }];
    draft.eventLinks = [{
      fromEvent: { source: "draft", key: "explained" },
      toEvent: { source: "draft", key: "child-cause" },
      type: "enabled_by",
    }, {
      fromEvent: { source: "draft", key: "explained" },
      toEvent: { source: "existing", id: first.events[0]!.id },
      type: "enabled_by",
    }];
    draft.outcome.resultingEvents = [{
      source: "draft",
      key: "explained",
    }];
    const childTurn = ledger.commitAcceptedTurn(draft);
    const expectedLinks = [{
      fromEventId: childTurn.keyMaps.events.explained!,
      toEventId: first.events[0]!.id,
      type: "enabled_by" as const,
    }, {
      fromEventId: childTurn.keyMaps.events.explained!,
      toEventId: childTurn.keyMaps.events["child-cause"]!,
      type: "enabled_by" as const,
    }];

    const firstReconstruction = ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
    });
    const secondReconstruction = ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
    });

    expect(firstReconstruction.eventLinks).toEqual(expectedLinks);
    expect(secondReconstruction.eventLinks).toEqual(expectedLinks);
    expect(secondReconstruction).toEqual(firstReconstruction);

    ledger.close();
  });

  it("forks through inherited effective turns and rejects non-visible cutoffs", () => {
    const { ledger } = createLedger();
    const created = createWorld(ledger);
    const { first, second } = commitRootHistory(ledger, created);
    const child = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
      name: "child",
    });
    const childTurn = ledger.commitAcceptedTurn(childOverlayDraft(
      created.world.id,
      child.id,
      null,
      first.entities[0]!.id,
    ));
    const sibling = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: first.turn.id,
      name: "sibling",
    });
    const siblingTurn = ledger.commitAcceptedTurn(exclusiveEntityDraft(
      created.world.id,
      sibling.id,
      "Sibling Sera",
    ));
    const descendant = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: child.id,
      throughTurnId: childTurn.turn.id,
      name: "descendant",
    });
    const descendantTurn = ledger.commitAcceptedTurn(exclusiveEntityDraft(
      created.world.id,
      descendant.id,
      "Descendant Daro",
    ));
    const otherWorld = createWorld(ledger, "The Glass Observatory");
    const otherTurn = ledger.commitAcceptedTurn(exclusiveEntityDraft(
      otherWorld.world.id,
      otherWorld.rootBranch.id,
      "Other-world Orin",
    ));

    const inheritedFork = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: child.id,
      throughTurnId: first.turn.id,
      name: "inherited-cutoff",
    });
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: inheritedFork.id,
    }).turns).toEqual([first.turn]);

    for (const throughTurnId of [
      second.turn.id,
      siblingTurn.turn.id,
      descendantTurn.turn.id,
      otherTurn.turn.id,
      "unknown-turn",
    ]) {
      expect(() => ledger.forkBranch({
        worldId: created.world.id,
        sourceBranchId: child.id,
        throughTurnId,
        name: `invalid-${throughTurnId}`,
      })).toThrow(/not visible/i);
    }

    ledger.close();
  });

  it("implements undo by forking before an effective turn and returns root-to-leaf lineage", () => {
    const { ledger } = createLedger();
    const created = createWorld(ledger);
    const { first, second } = commitRootHistory(ledger, created);

    const undoSecond = ledger.forkBeforeTurn({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      turnId: second.turn.id,
      name: "undo-second",
    });
    expect(undoSecond.forkedFromTurnId).toBe(first.turn.id);
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: undoSecond.id,
    }).turns).toEqual([first.turn]);

    const undoFirst = ledger.forkBeforeTurn({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      turnId: first.turn.id,
      name: "undo-first",
    });
    expect(undoFirst).not.toHaveProperty("forkedFromTurnId");
    expect(ledger.reconstruct({
      worldId: created.world.id,
      branchId: undoFirst.id,
    }).turns).toEqual([]);

    const nested = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: undoSecond.id,
      throughTurnId: first.turn.id,
      name: "nested",
    });
    expect(ledger.getBranchLineage(created.world.id, nested.id)).toEqual([
      created.rootBranch,
      undoSecond,
      nested,
    ]);

    expect(() => ledger.forkBeforeTurn({
      worldId: created.world.id,
      sourceBranchId: undoSecond.id,
      turnId: second.turn.id,
      name: "undo-non-visible",
    })).toThrow(/not visible/i);

    ledger.close();
  });

  it("rejects corrupt branch cycles, missing parents, world mismatches, and absent parent cutoffs", () => {
    const { path, ledger } = createLedger();
    const created = createWorld(ledger);
    const { first } = commitRootHistory(ledger, created);
    const otherWorld = createWorld(ledger, "The Copper Vale");
    const otherTurn = ledger.commitAcceptedTurn(exclusiveEntityDraft(
      otherWorld.world.id,
      otherWorld.rootBranch.id,
      "Vale walker",
    ));

    mutateDatabase(path, (database) => {
      const insert = database.prepare(
        `INSERT INTO branches (
          id, world_id, parent_branch_id, forked_from_turn_id, name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      );
      insert.run(
        "missing-parent",
        created.world.id,
        "absent-branch",
        null,
        "missing-parent",
        timestamp,
      );
      insert.run(
        "mismatched-parent",
        created.world.id,
        otherWorld.rootBranch.id,
        null,
        "mismatched-parent",
        timestamp,
      );
      insert.run(
        "absent-cutoff",
        created.world.id,
        created.rootBranch.id,
        otherTurn.turn.id,
        "absent-cutoff",
        timestamp,
      );
      insert.run(
        "cycle-a",
        created.world.id,
        created.rootBranch.id,
        first.turn.id,
        "cycle-a",
        timestamp,
      );
      insert.run(
        "cycle-b",
        created.world.id,
        "cycle-a",
        first.turn.id,
        "cycle-b",
        timestamp,
      );
      database.prepare(
        "UPDATE branches SET parent_branch_id = ? WHERE id = ?",
      ).run("cycle-b", "cycle-a");
    });

    expect(() => ledger.reconstruct({
      worldId: created.world.id,
      branchId: "missing-parent",
    })).toThrow(/parent.*does not exist/i);
    expect(() => ledger.reconstruct({
      worldId: created.world.id,
      branchId: "mismatched-parent",
    })).toThrow(/world/i);
    expect(() => ledger.reconstruct({
      worldId: created.world.id,
      branchId: "absent-cutoff",
    })).toThrow(/not visible.*parent/i);
    expect(() => ledger.getBranchLineage(
      created.world.id,
      "cycle-a",
    )).toThrow(/cycle/i);

    ledger.close();
  });
});
