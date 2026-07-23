import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";
import type {
  AcceptedTurnDraft,
  CreatedWorld,
} from "../../src/kernel/types.js";

const timestamp = "2026-07-23T00:00:00.000Z";

const createLedger = () => {
  const directory = mkdtempSync(join(tmpdir(), "world-ledger-inspect-"));
  const path = join(directory, "ledger.sqlite");
  let generatedIds = 0;
  return {
    path,
    ledger: new SqliteWorldLedger(path, {
      now: () => timestamp,
      generateId: () => `generated-${++generatedIds}`,
    }),
  };
};

const createWorld = (ledger: SqliteWorldLedger): CreatedWorld =>
  ledger.createWorld({
    seedId: "salt-archive",
    seedVersion: 1,
    title: "The Salt Archive",
    rootBranchName: "main",
  });

const preparationDraft = (
  worldId: string,
  branchId: string,
): AcceptedTurnDraft => ({
  worldId,
  branchId,
  expectedHeadTurnId: null,
  playerInput: "I prepare the archive seal.",
  entities: [{
    key: "seal",
    lineage: { source: "new" },
    type: "object",
    canonicalName: "Archive seal",
    aliases: [],
    status: "materialized",
    introducedByEventKey: "seal-prepared",
  }],
  claims: [{
    key: "seal-ready",
    scope: "world",
    subjectEntities: [{ source: "draft", key: "seal" }],
    text: "The archive seal is ready.",
    stance: "accepts",
    confidence: "certain",
    status: "confirmed",
    visibility: "hidden",
    sourceEvent: { source: "draft", key: "seal-prepared" },
  }],
  obligations: [{
    key: "test-seal",
    kind: "thread",
    causalStrength: "optional",
    description: "Test the prepared archive seal.",
    salience: "high",
    status: "open",
    sourceEvent: { source: "draft", key: "seal-prepared" },
    participantEntities: [{ source: "draft", key: "seal" }],
  }],
  events: [{
    key: "seal-prepared",
    summary: "The archive seal is prepared.",
    participantEntities: [{ source: "draft", key: "seal" }],
  }],
  eventLinks: [],
  outcome: {
    attemptedAction: "Prepare the archive seal.",
    resolution: "succeeds",
    enablingClaims: [],
    obstructingClaims: [],
    resultingEvents: [{ source: "draft", key: "seal-prepared" }],
    justification: "The seal accepts the preparation.",
  },
  claimTransitions: [],
  obligationTransitions: [],
});

describe("SqliteWorldLedger.inspectBranch", () => {
  it("composes a complete developer inspection from reconstructed state", () => {
    const { ledger } = createLedger();
    const created = createWorld(ledger);
    const preparation = ledger.commitAcceptedTurn(preparationDraft(
      created.world.id,
      created.rootBranch.id,
    ));
    const child = ledger.forkBranch({
      worldId: created.world.id,
      sourceBranchId: created.rootBranch.id,
      throughTurnId: preparation.turn.id,
      name: "test-the-seal",
    });
    const outcomeDraft: AcceptedTurnDraft = {
      worldId: created.world.id,
      branchId: child.id,
      expectedHeadTurnId: null,
      playerInput: "I test the prepared seal.",
      entities: [],
      claims: [],
      obligations: [],
      events: [{
        key: "test-started",
        summary: "The seal test begins.",
        participantEntities: [{
          source: "existing",
          id: preparation.entities[0]!.id,
        }],
      }, {
        key: "test-passed",
        summary: "The prepared seal holds.",
        participantEntities: [{
          source: "existing",
          id: preparation.entities[0]!.id,
        }],
      }],
      eventLinks: [{
        fromEvent: { source: "draft", key: "test-passed" },
        toEvent: { source: "draft", key: "test-started" },
        type: "enabled_by",
      }],
      outcome: {
        attemptedAction: "Test the prepared seal.",
        resolution: "succeeds",
        enablingClaims: [{
          source: "existing",
          id: preparation.claims[0]!.id,
        }],
        obstructingClaims: [],
        resultingEvents: [{ source: "draft", key: "test-passed" }],
        justification: "The prior preparation enables the seal to hold.",
      },
      claimTransitions: [{
        claim: { source: "existing", id: preparation.claims[0]!.id },
        status: "invalidated",
        causedByEvent: { source: "draft", key: "test-passed" },
      }],
      obligationTransitions: [{
        obligation: {
          source: "existing",
          id: preparation.obligations[0]!.id,
        },
        status: "resolved",
        causedByEvent: { source: "draft", key: "test-passed" },
      }],
    };
    const outcome = ledger.commitAcceptedTurn(outcomeDraft);
    const state = ledger.reconstruct({
      worldId: created.world.id,
      branchId: child.id,
    });

    const inspection = ledger.inspectBranch({
      worldId: created.world.id,
      branchId: child.id,
    });

    expect(inspection.world).toEqual(created.world);
    expect(inspection.lineage).toEqual([created.rootBranch, child]);
    expect(inspection).not.toHaveProperty("throughTurnId");
    expect(inspection.turns).toEqual([preparation.turn, outcome.turn]);
    expect(inspection.turns[1]!.acceptedOperations).toEqual(
      outcome.turn.acceptedOperations,
    );
    expect(inspection.transitions).toEqual(
      outcome.turn.acceptedOperations
        .filter((operation) => operation.kind.startsWith("transition_"))
        .map((operation) => ({
          turn: outcome.turn,
          operation,
          causedByEvent: outcome.events[1],
        })),
    );
    expect(inspection.entities).toEqual(state.entities);
    expect(inspection.claims).toEqual(state.claims);
    expect(inspection.claims[0]!.visibility).toBe("hidden");
    expect(inspection.obligations).toEqual(state.obligations);
    expect(inspection.events).toEqual(state.events);
    expect(inspection.outcomes).toEqual([
      {
        outcome: preparation.outcome,
        resultingEvents: preparation.events,
      },
      {
        outcome: outcome.outcome,
        resultingEvents: [outcome.events[1]],
      },
    ]);
    expect(inspection.eventLinks).toEqual([{
      type: "enabled_by",
      explainedEvent: outcome.events[1],
      causeEvent: outcome.events[0],
    }]);
    expect(JSON.stringify(inspection)).not.toMatch(
      /privateReasoning|chainOfThought/i,
    );

    const throughPreparation = ledger.inspectBranch({
      worldId: created.world.id,
      branchId: child.id,
      throughTurnId: preparation.turn.id,
    });
    expect(throughPreparation.throughTurnId).toBe(preparation.turn.id);
    expect(throughPreparation.turns).toEqual([preparation.turn]);
    expect(throughPreparation.events).toEqual(preparation.events);

    ledger.close();
  });

  it("rejects a stored causal link whose cause is not earlier", () => {
    const { path, ledger } = createLedger();
    const created = createWorld(ledger);
    const draft = preparationDraft(
      created.world.id,
      created.rootBranch.id,
    );
    draft.events.push({
      key: "seal-tested",
      summary: "The archive seal is tested.",
      participantEntities: [{ source: "draft", key: "seal" }],
    });
    draft.eventLinks.push({
      fromEvent: { source: "draft", key: "seal-tested" },
      toEvent: { source: "draft", key: "seal-prepared" },
      type: "enabled_by",
    });
    const committed = ledger.commitAcceptedTurn(draft);
    ledger.close();

    const database = new DatabaseSync(path);
    database.prepare(
      `UPDATE event_links
       SET from_event_id = ?, to_event_id = ?
       WHERE from_event_id = ? AND to_event_id = ? AND type = ?`,
    ).run(
      committed.events[0]!.id,
      committed.events[1]!.id,
      committed.events[1]!.id,
      committed.events[0]!.id,
      "enabled_by",
    );
    database.close();

    const corruptLedger = new SqliteWorldLedger(path);
    expect(() => corruptLedger.inspectBranch({
      worldId: created.world.id,
      branchId: created.rootBranch.id,
    })).toThrow(/cause.*earlier/i);
    corruptLedger.close();
  });
});
