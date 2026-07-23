import { describe, expect, it } from "vitest";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";
import type { AcceptedTurnDraft } from "../../src/kernel/types.js";

const timestamp = "2026-07-23T00:00:00.000Z";

const createLedger = () => {
  let generatedIds = 0;
  return new SqliteWorldLedger(":memory:", {
    now: () => timestamp,
    generateId: () => `generated-${++generatedIds}`,
  });
};

const createWorld = (ledger: SqliteWorldLedger, title = "The Salt Archive") =>
  ledger.createWorld({
    seedId: title.toLowerCase().replaceAll(" ", "-"),
    seedVersion: 1,
    title,
    rootBranchName: "main",
  });

const createDraft = (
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

describe("SqliteWorldLedger.getBranchCommitContext", () => {
  it("returns an empty local context for a new root branch", () => {
    const ledger = createLedger();
    const created = createWorld(ledger);

    expect(ledger.getBranchCommitContext({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    })).toEqual({ headTurnId: null, nextOrdinal: 1 });
  });

  it("returns the local head and next ordinal after a local turn", () => {
    const ledger = createLedger();
    const created = createWorld(ledger);
    const committed = ledger.commitAcceptedTurn(createDraft(
      created.world.id,
      created.rootBranch.id,
      null,
      "I open the archive door.",
    ));

    expect(ledger.getBranchCommitContext({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    })).toEqual({ headTurnId: committed.turn.id, nextOrdinal: 2 });
  });

  it("does not treat inherited parent turns as a child local head", () => {
    const ledger = createLedger();
    const created = createWorld(ledger);
    const parentTurn = ledger.commitAcceptedTurn(createDraft(
      created.world.id,
      created.rootBranch.id,
      null,
      "I open the archive door.",
    ));
    const child = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: parentTurn.turn.id,
      name: "east-wing",
    });

    expect(ledger.getBranchCommitContext({
      worldId: created.world.id,
      branchId: child.id,
    })).toEqual({ headTurnId: null, nextOrdinal: 1 });
  });

  it("returns the first local child turn instead of its inherited parent turn", () => {
    const ledger = createLedger();
    const created = createWorld(ledger);
    const parentTurn = ledger.commitAcceptedTurn(createDraft(
      created.world.id,
      created.rootBranch.id,
      null,
      "I open the archive door.",
    ));
    const child = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: parentTurn.turn.id,
      name: "east-wing",
    });
    const childTurn = ledger.commitAcceptedTurn(createDraft(
      created.world.id,
      child.id,
      null,
      "I take the east passage.",
    ));

    expect(ledger.getBranchCommitContext({
      worldId: created.world.id,
      branchId: child.id,
    })).toEqual({ headTurnId: childTurn.turn.id, nextOrdinal: 2 });
    expect(childTurn.turn.id).not.toBe(parentTurn.turn.id);
  });

  it("rejects wrong-world and missing-branch lookups", () => {
    const ledger = createLedger();
    const created = createWorld(ledger);
    const otherWorld = createWorld(ledger, "The Ember Archive");

    expect(() => ledger.getBranchCommitContext({
      worldId: otherWorld.world.id,
      branchId: created.rootBranch.id,
    })).toThrow(/belongs to world/i);
    expect(() => ledger.getBranchCommitContext({
      worldId: created.world.id,
      branchId: "missing-branch",
    })).toThrow(/does not exist/i);
  });
});
