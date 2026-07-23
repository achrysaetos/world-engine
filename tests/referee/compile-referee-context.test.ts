import { describe, expect, it } from "vitest";
import { compileRefereeContext } from "../../src/referee/compile-referee-context.js";
import type {
  ReconstructedState,
  TurnArtifactRecord,
} from "../../src/kernel/types.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

const state = (): ReconstructedState => ({
  worldId: "world-1",
  branchId: "branch-child",
  turns: [{
    id: "turn-inherited",
    worldId: "world-1",
    branchId: "branch-main",
    ordinal: 1,
    playerInput: "I prepare the seal.",
    committedAt: "2026-07-23T00:00:00.000Z",
    acceptedOperations: [],
  }, {
    id: "turn-child",
    worldId: "world-1",
    branchId: "branch-child",
    ordinal: 2,
    playerInput: "I test the seal.",
    committedAt: "2026-07-23T00:01:00.000Z",
    acceptedOperations: [],
  }],
  entities: [{
    id: "entity-seal",
    lineageId: "lineage-seal",
    worldId: "world-1",
    branchId: "branch-main",
    type: "object",
    aliases: [],
    status: "materialized",
    introducedByEventId: "event-prepared",
  }],
  claims: [{
    id: "claim-hidden",
    worldId: "world-1",
    branchId: "branch-main",
    scope: "world",
    subjectEntityIds: ["entity-seal"],
    text: "The seal was prepared in private.",
    stance: "accepts",
    status: "confirmed",
    visibility: "hidden",
    sourceEventId: "event-prepared",
  }],
  obligations: [{
    id: "obligation-test",
    worldId: "world-1",
    branchId: "branch-main",
    sourceEventId: "event-prepared",
    participantEntityIds: ["entity-seal"],
    kind: "thread",
    causalStrength: "optional",
    description: "Test the prepared seal.",
    salience: "high",
    status: "open",
  }],
  events: [{
    id: "event-prepared",
    worldId: "world-1",
    branchId: "branch-main",
    turnId: "turn-inherited",
    summary: "The archive seal is prepared.",
    participantIds: ["entity-seal"],
  }, {
    id: "event-tested",
    worldId: "world-1",
    branchId: "branch-child",
    turnId: "turn-child",
    summary: "The prepared seal is tested.",
    participantIds: ["entity-seal"],
  }],
  eventLinks: [{
    fromEventId: "event-tested",
    toEventId: "event-prepared",
    type: "enabled_by",
  }],
  outcomes: [{
    id: "outcome-test",
    worldId: "world-1",
    branchId: "branch-child",
    turnId: "turn-child",
    attemptedAction: "Test the seal.",
    resolution: "succeeds",
    enablingClaimIds: ["claim-hidden"],
    obstructingClaimIds: [],
    resultingEventIds: ["event-tested"],
    justification: "The earlier preparation enables the test.",
  }],
});

const artifact = (): TurnArtifactRecord => ({
  turnId: "turn-child",
  narration: "The seal holds.",
  implicationDispositions: [],
  contextSelection: {
    strategy: "full_compact_state_m3",
    included: [],
    omitted: [],
    estimatedInputTokens: 0,
  },
  validationResults: [],
  modelAttempts: [],
  promptVersion: 1,
  repairCount: 0,
  acceptedResponse: {},
});

describe("compileRefereeContext", () => {
  it("compiles the complete seed, effective state, and supplied recent narration", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const context = compileRefereeContext({
      seed,
      state: state(),
      recentArtifacts: [artifact()],
    });

    expect(context.packet.seed).toEqual(seed);
    expect(context.packet.state).toMatchObject({
      turns: state().turns,
      entities: state().entities,
      claims: state().claims,
      obligations: state().obligations,
      events: state().events,
      outcomes: state().outcomes,
    });
    expect(context.packet.seed.immutableRules).toEqual(seed.immutableRules);
    expect(context.packet.state.claims[0]).toMatchObject({
      id: "claim-hidden",
      visibility: "hidden",
    });
    expect(context.packet.state.eventLinks).toEqual([{
      id: "event-tested:enabled_by:event-prepared",
      fromEventId: "event-tested",
      toEventId: "event-prepared",
      type: "enabled_by",
    }]);
    expect(context.packet.recentNarrations).toEqual([{
      turnId: "turn-child",
      narration: "The seal holds.",
    }]);
  });

  it("includes each seed and effective state record once with deterministic diagnostics", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const source = state();
    source.entities.push({ ...source.entities[0]! });
    const first = compileRefereeContext({
      seed,
      state: source,
      recentArtifacts: [artifact()],
    });
    const second = compileRefereeContext({
      seed,
      state: source,
      recentArtifacts: [artifact()],
    });

    expect(first.packet.state.entities).toHaveLength(1);
    expect(first.contextSelection.included).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "seed", id: seed.id, reason: expect.any(String) }),
      expect.objectContaining({ kind: "turn", id: "turn-inherited", reason: expect.any(String) }),
      expect.objectContaining({ kind: "entity", id: "entity-seal", reason: expect.any(String) }),
      expect.objectContaining({ kind: "claim", id: "claim-hidden", reason: expect.any(String) }),
      expect.objectContaining({ kind: "obligation", id: "obligation-test", reason: expect.any(String) }),
      expect.objectContaining({ kind: "event", id: "event-prepared", reason: expect.any(String) }),
      expect.objectContaining({ kind: "event_link", id: "event-tested:enabled_by:event-prepared", reason: expect.any(String) }),
      expect.objectContaining({ kind: "outcome", id: "outcome-test", reason: expect.any(String) }),
      expect.objectContaining({ kind: "narration", id: "turn-child", reason: expect.any(String) }),
    ]));
    expect(first.contextSelection.omitted).toEqual([]);
    expect(first.contextSelection.estimatedInputTokens).toBe(
      Math.ceil(JSON.stringify(first.packet).length / 4),
    );
    expect(second.contextSelection).toEqual(first.contextSelection);
  });

  it("compiles an empty reconstructed state", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const context = compileRefereeContext({
      seed,
      state: {
        worldId: "world-empty",
        branchId: "branch-empty",
        turns: [],
        entities: [],
        claims: [],
        obligations: [],
        events: [],
        eventLinks: [],
        outcomes: [],
      },
      recentArtifacts: [],
    });

    expect(context.packet.state).toEqual({
      worldId: "world-empty",
      branchId: "branch-empty",
      turns: [],
      entities: [],
      claims: [],
      obligations: [],
      events: [],
      eventLinks: [],
      outcomes: [],
    });
    expect(context.contextSelection.included).toEqual([{
      kind: "seed",
      id: seed.id,
      reason: "Complete authored seed for this world.",
    }]);
  });
});
